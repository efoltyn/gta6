/* ============================================================
   systems/audio.js - local recorded-sample audio for every mode.

   Non-combat foley (steps, doors, impacts, UI) stays the BANK of
   decoded local CC0 recordings. GUNS and the CAR ENGINE were redone
   from scratch (the old gun voices were pitch-shifted re-uses of two
   recordings = toy pops; the old engine was a 3-saw drone = lawnmower).

   SAMPLE-FIRST: at init we try-load an optional manifest of dedicated
   recordings (assets/audio/guns/*.m4a + assets/audio/car/*.m4a). Every
   file is OPTIONAL — a missing file silently falls back, per-sound, to
   the synthesis below. A separate pipeline drops the files in; the code
   only knows the names.

   GUNSHOT SYNTHESIS V2 (the fallback voice): per shot we layer what a
   real report is made of —
     CRACK  2-4ms highpassed noise click           (the mechanical snap)
     BODY   noise through a bandpass whose center  (the blast itself —
            SWEEPS DOWN fast ~1.4kHz -> ~300Hz      the downward sweep is
            with an exponential decay)              what reads "gunshot")
     THUMP  a sine pitch-drop 150 -> 40Hz           (the chest hit)
     TAIL   0.4-1.4s of quiet lowpassed noise       (the city-canyon echo)
   Each gun class gets its own table (crack/body/thump/tail/jitter) so
   you can threat-read by ear: pistol=sharp+short, deagle=deeper thump,
   SMG=short body almost no tail (18rps must not smear), carbine=cracky
   high sweep, AK-47=deepest body+thump+longest tail, shotgun=DOUBLE
   body burst+biggest thump, sniper=max everything+pre-crack, LMG=AK
   body with a short tail. ALL gunfire (sample or synth) runs through
   one shared soft compressor bus so auto fire can't phase or clip.
   Distant fire (>60u) prefers guns/distant.m4a through the far-field
   muffle+slap-echo bus, so far gang wars read as ambience.

   CAR ENGINE V2 (CBZ.carAudio): when car/idle.m4a + car/rev.m4a are
   loaded, the motor is a TWO-LOOP CROSSFADER — both loops always
   running, playbackRate riding the revs (~±20%), an equal-power
   crossfade between them by RPM, plus a filtered-noise intake layer on
   throttle (how real racing games fake engines; works with any decent
   loop). Synth fallback is a PULSE-TRAIN engine: a pulse oscillator at
   the actual cylinder-firing rate (RPM/60 * cyl/2 Hz) shaped through
   two resonant bandpass formants (exhaust ~90-180Hz, body ~300-600Hz)
   + intake noise — combustion is PULSES, not tones, which is why this
   reads as an engine where the saw stack never did. Five flavors kept
   (sports=higher formants/faster response, truck=lower/slower, bike=
   single-cylinder thump at half rate). Gear-step pitch drops + the
   clutch-cut dip kept; update() signature + the 0.4s watchdog kept.
   Screech prefers car/screech.m4a (rate tracks slip); the synth
   fallback is gated to CHIRP at slip onset instead of droning.
   Ignition = car/start.m4a (synth starter-whirr fallback). Horn =
   car/horn.m4a (else a dual-tone 440+554Hz square — real horns are
   two notes) via sfx("horn").
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // ---- SOUND REVIEW DEBUGGER ----------------------------------------------
  // F8 (or ?soundDebug=1) shows only sounds that make it past mapping,
  // cooldown and loading and are actually scheduled to play. Each row carries
  // the logical cue, the selected recording/procedural voice, and its caller,
  // so a bad sound can be traced without guessing which of the many CBZ.sfx()
  // call sites produced it. Multiplayer voice chat intentionally lives outside
  // this debugger: it is another player's microphone, not a game sound.
  const SOUND_DEBUG_STORAGE = "cbz.soundDebug";
  const SOUND_DEBUG_MAX_ROWS = 8;
  const SOUND_DEBUG_ROW_LIFE = 9000;
  let soundDebugEnabled = false;
  let soundDebugRoot = null;
  let soundDebugList = null;
  const soundDebugRows = [];
  const soundDebugHistory = [];

  try {
    const q = new URLSearchParams(location.search).get("soundDebug");
    if (/^(?:1|true|on)$/i.test(q || "")) soundDebugEnabled = true;
    else if (/^(?:0|false|off)$/i.test(q || "")) soundDebugEnabled = false;
    else soundDebugEnabled = sessionStorage.getItem(SOUND_DEBUG_STORAGE) === "1";
  } catch (e) {}

  function soundDebugNow() {
    return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  }
  function soundDebugFile(file) {
    return String(file || "procedural synth").replace(/assets\/audio\//g, "");
  }
  function soundDebugCaller() {
    try {
      const lines = String(new Error().stack || "").split("\n");
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (/systems\/audio\.js|world\/water_underwater\.js/.test(line)) continue;
        const hit = line.match(/((?:src|tools)\/[^)\s]+:\d+):\d+/);
        if (hit) return hit[1].replace(/\?[^:]+(?=:\d+$)/, "");
      }
    } catch (e) {}
    return "";
  }
  function ensureSoundDebug() {
    if (soundDebugRoot || typeof document === "undefined" || !document.body) return soundDebugRoot;
    const root = document.createElement("div");
    root.id = "soundDebug";
    root.setAttribute("aria-hidden", "true");
    root.style.cssText =
      "position:fixed;right:max(12px,env(safe-area-inset-right,0px));" +
      "top:max(12px,env(safe-area-inset-top,0px));z-index:100000;" +
      "width:min(420px,calc(100vw - 24px));pointer-events:none;" +
      "font:12px/1.25 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;" +
      "color:#f5f7fa;text-shadow:0 1px 2px #000;display:none";

    const head = document.createElement("div");
    head.style.cssText =
      "display:flex;justify-content:space-between;gap:12px;margin-bottom:5px;" +
      "padding:7px 9px;border:1px solid rgba(255,208,64,.72);border-radius:7px;" +
      "background:rgba(8,10,14,.9);box-shadow:0 5px 18px rgba(0,0,0,.35)";
    const title = document.createElement("b");
    title.style.color = "#ffd650";
    title.textContent = "SOUND DEBUG";
    const key = document.createElement("span");
    key.style.color = "#b8c0cc";
    key.textContent = "F8 hide";
    head.appendChild(title);
    head.appendChild(key);

    soundDebugList = document.createElement("div");
    soundDebugList.style.cssText = "display:flex;flex-direction:column;gap:4px";
    root.appendChild(head);
    root.appendChild(soundDebugList);
    document.body.appendChild(root);
    soundDebugRoot = root;
    return root;
  }
  function removeSoundDebugRow(row) {
    const i = soundDebugRows.indexOf(row);
    if (i >= 0) soundDebugRows.splice(i, 1);
    clearTimeout(row.fadeTimer);
    clearTimeout(row.removeTimer);
    if (row.el && row.el.parentNode) row.el.parentNode.removeChild(row.el);
  }
  function armSoundDebugRow(row) {
    clearTimeout(row.fadeTimer);
    clearTimeout(row.removeTimer);
    row.el.style.opacity = "1";
    row.fadeTimer = setTimeout(function () {
      if (row.el) row.el.style.opacity = "0.28";
    }, SOUND_DEBUG_ROW_LIFE - 2500);
    row.removeTimer = setTimeout(function () { removeSoundDebugRow(row); }, SOUND_DEBUG_ROW_LIFE);
  }
  function renderSoundDebugRow(row) {
    row.nameEl.textContent = row.name + (row.count > 1 ? "  ×" + row.count : "");
    row.detailEl.textContent = row.detail;
    row.callerEl.textContent = row.caller ? "from " + row.caller : "";
  }
  function pushSoundDebug(name, detail, caller) {
    if (!soundDebugEnabled || !ensureSoundDebug()) return;
    const now = soundDebugNow();
    name = String(name || "unnamed");
    detail = soundDebugFile(detail);
    caller = String(caller || "");

    soundDebugHistory.push({ at: now, name: name, detail: detail, caller: caller });
    if (soundDebugHistory.length > 200) soundDebugHistory.shift();
    if (typeof console !== "undefined" && console.info) {
      console.info("[sound]", name, "—", detail, caller ? "— " + caller : "");
    }

    // Layered effects and automatic fire often schedule near-identical events
    // within a few milliseconds. Collapse those into a readable counter while
    // preserving different assets/callers as separate rows.
    const newest = soundDebugRows[0];
    if (newest && newest.name === name && newest.detail === detail &&
        newest.caller === caller && now - newest.at < 350) {
      newest.at = now;
      newest.count++;
      renderSoundDebugRow(newest);
      armSoundDebugRow(newest);
      return;
    }

    const el = document.createElement("div");
    el.style.cssText =
      "padding:7px 9px;border-left:3px solid #ffd650;border-radius:5px;" +
      "background:rgba(8,10,14,.86);box-shadow:0 4px 14px rgba(0,0,0,.3);" +
      "transition:opacity .28s linear;overflow-wrap:anywhere";
    const nameEl = document.createElement("div");
    nameEl.style.cssText = "font-size:14px;font-weight:800;color:#fff";
    const detailEl = document.createElement("div");
    detailEl.style.cssText = "margin-top:2px;color:#ffd650";
    const callerEl = document.createElement("div");
    callerEl.style.cssText = "margin-top:2px;color:#9aa6b5;font-size:10px";
    el.appendChild(nameEl);
    el.appendChild(detailEl);
    el.appendChild(callerEl);
    soundDebugList.insertBefore(el, soundDebugList.firstChild);

    const row = { el: el, nameEl: nameEl, detailEl: detailEl, callerEl: callerEl,
      name: name, detail: detail, caller: caller, count: 1, at: now,
      fadeTimer: 0, removeTimer: 0 };
    soundDebugRows.unshift(row);
    renderSoundDebugRow(row);
    armSoundDebugRow(row);
    while (soundDebugRows.length > SOUND_DEBUG_MAX_ROWS) {
      removeSoundDebugRow(soundDebugRows[soundDebugRows.length - 1]);
    }
  }
  function debugSoundPlayed(name, detail, when, caller) {
    if (!soundDebugEnabled) return;
    caller = caller || soundDebugCaller();
    let wait = 0;
    if (ctx && typeof when === "number") wait = Math.max(0, (when - ctx.currentTime) * 1000);
    if (wait > 8) {
      setTimeout(function () { pushSoundDebug(name, detail, caller); }, wait);
    } else {
      pushSoundDebug(name, detail, caller);
    }
  }
  function setSoundDebugEnabled(enabled, persist) {
    soundDebugEnabled = !!enabled;
    const root = soundDebugEnabled ? ensureSoundDebug() : soundDebugRoot;
    if (root) root.style.display = soundDebugEnabled ? "block" : "none";
    if (persist !== false) {
      try { sessionStorage.setItem(SOUND_DEBUG_STORAGE, soundDebugEnabled ? "1" : "0"); } catch (e) {}
    }
    return soundDebugEnabled;
  }
  function clearSoundDebug() {
    while (soundDebugRows.length) removeSoundDebugRow(soundDebugRows[0]);
    soundDebugHistory.length = 0;
  }

  CBZ.debugSoundPlayed = debugSoundPlayed;
  CBZ.soundDebug = {
    enable: function (enabled) { return setSoundDebugEnabled(enabled !== false); },
    toggle: function () { return setSoundDebugEnabled(!soundDebugEnabled); },
    clear: clearSoundDebug,
    enabled: function () { return soundDebugEnabled; },
    history: function () { return soundDebugHistory.slice(); },
  };
  if (typeof addEventListener === "function") {
    addEventListener("keydown", function (e) {
      if (e.code !== "F8" && e.key !== "F8") return;
      if (e.repeat) return;
      e.preventDefault();
      setSoundDebugEnabled(!soundDebugEnabled);
    }, true);
  }
  if (soundDebugEnabled) setSoundDebugEnabled(true, false);

  const A = "assets/audio/";
  const K = A + "kenney/";
  const O = A + "oga/";
  const R = A + "rse/";
  const W = A + "web/"; // real recordings pulled from Wikimedia Commons (PD/CC), encoded m4a for iOS

  // ---- OPTIONAL dedicated gun/car recordings (the sample-first layer) ----
  // Every entry may 404 — loadSamples() swallows failures and the per-sound
  // code checks S(key) before falling back to synthesis. Never assume presence.
  const SAMPLES = {
    "gun.pistol":   A + "guns/pistol.m4a",
    "gun.smg":      A + "guns/smg.m4a",
    "gun.rifle":    A + "guns/rifle.m4a",     // carbine class
    "gun.ak47":     A + "guns/ak47.m4a",
    "gun.shotgun":  A + "guns/shotgun.m4a",
    "gun.sniper":   A + "guns/sniper.m4a",
    "gun.deagle":   A + "guns/deagle.m4a",
    "gun.lmg":      A + "guns/lmg.m4a",
    "gun.distant":  A + "guns/distant.m4a",   // far muffled gunfire (far-field bus)
    "gun.tail":     A + "guns/tail.m4a",      // urban gunshot echo tail
    "car.idle":     A + "car/idle.m4a",       // loopable engine idle
    "car.rev":      A + "car/rev.m4a",        // loopable mid-high RPM
    "car.start":    A + "car/start.m4a",      // ignition
    "car.screech":  A + "car/screech.m4a",    // tire squeal (loop)
    "car.horn":     A + "car/horn.m4a",
    "car.skid_stop": A + "car/skid_stop.m4a",
  };
  const samples = new Map(); // short key -> AudioBuffer (only successful loads)
  const sampleTried = new Set();
  function loadSample(key) {
    if (!ctx || !SAMPLES[key] || samples.has(key) || sampleTried.has(key)) return;
    sampleTried.add(key);
    fetch(SAMPLES[key]).then(function (res) {
      if (!res.ok) throw new Error("missing");
      return res.arrayBuffer();
    }).then(decode).then(function (buffer) {
      if (buffer) samples.set(key, buffer);
    }).catch(function () { /* optional file — synth fallback owns this sound */ });
  }
  function S(key) {
    const b = samples.get(key);
    if (b) return b;
    if (ctx && SAMPLES[key] && !sampleTried.has(key)) loadSample(key);
    return null;
  }

  /* ============================================================
     THE LOUDNESS SCHEME — every gain below is a real decibel

     These gains used to be authored one cue at a time, by ear, over months.
     Nobody ever put them side by side, so nothing enforced a hierarchy. When
     they finally were measured (tools/sound-loudness.mjs decodes every file in
     a real browser and reports peak + loudest-400 ms RMS), the bank said:

       a dropped coin  -6.7 dBFS          a punch to a body  -17.7 dBFS

     ELEVEN DECIBELS THE WRONG WAY. In the world those two events are about
     50 dB SPL and 80 dB SPL at a metre — the punch is thirty decibels LOUDER,
     roughly thirty times the pressure. And 26 of the 33 cues landed above the
     master compressor's -12 dBFS threshold, where a 5:1 ratio squashes
     everything into everything else: a gunshot and a coin came out of that
     stage within a couple of dB of each other. Nothing sounded important
     because, at the output, nothing was.

     So the bank is now DERIVED, not tuned. Each cue names the real-world sound
     pressure level of the thing it depicts (dB SPL at 1 m, sourced in
     scrolls/claude/sound.md — 3M's Noise Navigator database of 1700+ measurements
     where one exists, anchored between two measured neighbours where it does
     not), and the mix maps that onto:

         target dBFS = -0.2 + (dB SPL - 170) x 0.2      [clamped at -0.2]

     A fifth of a decibel per decibel: 145 dB of world into a 27 dB window,
     which is the same order as Wwise HDR's recommended window and DICE's
     Frostbite mapping. Anchored at the LOUD end (a grenade keeps the level it
     already had) so the game's perceived volume does not move and no makeup
     gain is needed — everything else falls in below it, in proportion.

     The number beside each cue is that SPL. The gain is what
     tools/sound-loudness.mjs says lands that recording on its target, and that
     tool re-derives and re-checks the whole table on demand: it is the ratchet,
     not this comment. Three cues are deliberate EXCEPTIONS, each labelled below.
     ============================================================ */
  // Each effect can contain multiple recorded layers. Files within a layer
  // are variants; one is picked per play so repeated footsteps and hits vary.
  const BANK = {
    // Handling money, a key, a belt pouch, a jacket: all of it is quieter than
    // speech, and all of it used to be louder than a fist landing.
    coin: fx([K + "handleCoins.m4a", K + "handleCoins2.m4a"], 0.056, 0.06),          // 50 dB
    key: fx([O + "sfx100v2_lock_open_01.m4a", K + "metalClick.m4a"], 0.092, 0.06),   // 55 dB
    loot: fx([K + "beltHandle1.m4a", K + "beltHandle2.m4a", K + "drop_001.m4a"], 0.061, 0.08), // 45 dB
    pickup: fx([K + "cloth1.m4a", K + "cloth2.m4a", K + "beltHandle1.m4a"], 0.075, 0.06),      // 40 dB
    equip: fx([K + "clothBelt.m4a", K + "beltHandle2.m4a"], 0.081, 0.08),            // 45 dB

    // PHYSICAL DOORS ONLY. The old generic `door` cue randomized unrelated
    // open/close recordings and was requested by UI/state changes all over the
    // game. Direction-specific cues let the moving mechanism say exactly what
    // it is doing; source contracts below the bank keep fake callers out.
    // doorClose_1 is mastered ~4 LU louder than doorOpen_1, hence the lower
    // gain here — a closing leaf should not jump above nearby gunfire.
    // A slammed car door measures 65 dB at 10 m (Noise Navigator) = 85 dB at 1 m;
    // a door merely opening is a latch and a hinge, far below that.
    door_open: fx([K + "doorOpen_1.m4a"], 0.094, 0.12),   // 70 dB
    door_close: fx([K + "doorClose_1.m4a"], 0.12, 0.12),  // 85 dB
    // the light kind (city/carvista.js): tin, a hollow behind it, and the window's rattle
    car_door_tin: layers([
      part([K + "doorClose_1.m4a"], 0.095, 1.04, 1.12, 0, { bass: 2 }),
      part([O + "sfx100v2_door_03.m4a"], 0.045, 1.25, 1.36, 0.006, { lp: 2600 }),
      part([K + "metalClick.m4a"], 0.016, 0.80, 0.92, 0.045),
    ], 0.12),
    // a car's door is not a house's. The heavy kind (city/carkanzler.js): two hands of weight
    // meeting rubber, air going out of the room, and a quarter of a second later the lock drawing it home
    car_door_soft: layers([
      part([W + "thud_real.m4a"], 0.13, 0.56, 0.60, 0, { lp: 300, bass: 5, decay: 0.11 }),
      part([K + "doorClose_2.m4a"], 0.050, 0.66, 0.70, 0.010, { lp: 1300 }),
      part([O + "sfx100v2_lock_open_01.m4a"], 0.020, 0.58, 0.62, 0.26, { lp: 1500 }),
    ], 0.12),

    // This cue is source-gated in city/buildings.js: only a pane directly
    // broken by the player may request it. Ambient damage, NPC fire, crashes,
    // explosions and UI/state changes remain silent.
    glass: fx([O + "sfx100v2_glass_03.m4a", O + "sfx100v2_glass_05.m4a", K + "impactGlass_heavy_000.m4a", K + "impactGlass_heavy_001.m4a"], 0.17, 0.08), // 95 dB

    // POLICE SIREN, not an air-raid alarm (owner: "I hate the wanted sound —
    // there is no sound for being wanted in real life, only the siren of a real
    // cop"). "siren" is fired by seven call sites that all mean A POLICE UNIT IS
    // NEARBY, and every one of them was playing disaster_siren.m4a — a
    // civil-defence wail. That is why being wanted felt like an air raid rather
    // than like being chased: the sound was announcing a STATE, not a vehicle.
    // Pitched up and shortened so it reads as a car passing rather than a town
    // being evacuated, and quieter so the real cue is the cop you can see.
    // EXCEPTION TO THE SCHEME: an ambulance siren measures 120 dB at a metre,
    // which the table would put 6 dB ABOVE where this sits today. That raise is
    // refused — the owner's decision that the siren must not dominate outranks
    // the table, and the cue's own square-law rolloff (see sfx) already means
    // the number here is the level of a siren in your face, which is not the
    // situation it is ever played in.
    siren: layers([part([W + "disaster_siren.m4a"], 0.34, 1.42, 1.62)], 1.9),
    // THE TORNADO SIREN (systems/tornado.js T.siren): the same civil-defence
    // wail at its own pitch, which is what it is. Same file as `siren`, so the
    // decoded buffer is shared (no second 29 MB of PCM on a phone). Played
    // once per warning and stopped through opts.onSource when it is over.
    storm_siren: layers([part([W + "disaster_siren.m4a"], 0.3, 0.99, 1.01)], 20),
    // HAIL on roofs, cars and pavement: light metal and glass ticks pitched
    // up into stones. One voice per 0.09 s; tornado.js scales the volume by
    // how many landed near the listener that beat.
    hail: layers([part([K + "impactMetal_light_000.m4a", K + "impactMetal_light_001.m4a", K + "impactGlass_medium_000.m4a", K + "impactGlass_medium_001.m4a"], 0.05, 1.7, 2.5)], 0.09),
    // EXCEPTION: unmeasurable headless — lockdown_brief.m4a is the one bank
    // file with no .ogg/.wav twin, so tools/sound-loudness.mjs cannot decode it
    // without an AAC codec. Set from the scheme assuming the near-full-scale
    // mastering its siblings measure at (125 dB SPL -> -9.2 dBFS); re-measure
    // and correct the moment an .ogg twin exists.
    lockdown: fx([W + "lockdown_brief.m4a"], 0.35, 1.0),  // 125 dB, ESTIMATED

    step: fx([
      K + "footstep_concrete_000.m4a", K + "footstep_concrete_001.m4a",
      K + "footstep_concrete_002.m4a", K + "footstep_concrete_003.m4a",
      K + "footstep_concrete_004.m4a",
    ], 0.086, 0.045),                                                  // 60 dB
    // jumping is near-silent in reality — just a soft cloth/effort, NO arcade
    // whoosh (that cartoon swoosh was the "retarded" jump sound).
    jump: fx([K + "cloth1.m4a", K + "cloth2.m4a"], 0.083, 0.08),       // 40 dB
    // Fists use the recorded body hit only. The old randomized game-foley bank
    // made identical contact alternate between unrelated arcade slaps.
    // THE PUNCH BARELY MOVES, and that is the finding. Measured, it was already
    // at -17.7 dBFS against a -18.2 target: half a decibel out. A punch was
    // never the loudest thing in this game — it only SEEMED loud because
    // strangers' fists were played at full volume from anywhere in the world
    // (fixed by CBZ.worldSfx) and because the coin, the key and the belt pouch
    // beside it were all 10-17 dB too loud.
    punch: layers([
      part([W + "punch_real.m4a"], 0.47, 0.94, 1.04),                  // 80 dB
      part([W + "thud_real.m4a"], 0.14, 0.88, 0.98, 0.012),
    ], 0.035),
    hit: fx([W + "thud_real.m4a"], 0.13, 0.025),                       // 75 dB
    ko: layers([
      part([K + "impactPunch_heavy_000.m4a", K + "impactPunch_heavy_001.m4a", K + "impactPunch_heavy_002.m4a"], 0.15, 0.92, 1.04), // 85 dB
      part([W + "thud_real.m4a"], 0.081, 0.84, 0.96, 0.03),
    ], 0.09),
    // A fist cutting air is mostly sleeve movement. Keep this quiet and dry;
    // the recorded body impact above supplies the weight only on contact.
    whoosh: fx([K + "cloth1.m4a", K + "cloth2.m4a"], 0.074, 0.025),    // 35 dB
    headshot: layers([
      part([K + "impactPunch_heavy_001.m4a", K + "impactPunch_heavy_002.m4a"], 0.17, 1.08, 1.18), // 90 dB
      part([O + "sfx100v2_misc_04.m4a", K + "impactMetal_light_001.m4a"], 0.068, 1.1, 1.24, 0.012),
    ], 0.07),

    // (gun voices moved OUT of the recording bank — see GUNS below; the taser
    // is the one "shoot_" that stays a recording: it's an electric zap, not
    // a ballistic report, and the resonance+click pair already reads right)
    shoot_taser: layers([
      part([R + "resonance2.mp3"], 0.17, 1.55, 1.75),                  // 90 dB
      part([R + "click6.mp3", R + "click7.mp3"], 0.12, 1.0, 1.12),
    ], 0.1),
    tase: layers([
      part([R + "resonance2.mp3"], 0.17, 1.32, 1.5),                   // 90 dB
      part([R + "click6.mp3", R + "click7.mp3"], 0.11, 0.94, 1.08),
    ], 0.12),
    empty: fx([R + "click3.mp3", R + "click4.mp3", K + "metalClick.m4a"], 0.098, 0.09), // 70 dB
    reload: layers([
      part([K + "metalLatch.m4a", K + "metalClick.m4a"], 0.099, 0.92, 1.06),  // 75 dB
      part([K + "clothBelt.m4a", K + "beltHandle1.m4a"], 0.047, 0.94, 1.06, 0.08),
    ], 0.26),
    rack: fx([K + "metalLatch.m4a", O + "sfx100v2_metal_04.m4a", O + "sfx100v2_switch_02.m4a"], 0.11, 0.15), // 80 dB
    shell: fx([K + "impactMetal_light_000.m4a", K + "impactMetal_light_001.m4a", O + "sfx100v2_metal_03.m4a"], 0.082, 0.035), // 60 dB
    switch: layers([
      part([K + "switch_001.m4a", K + "switch_002.m4a", K + "switch_003.m4a"], 0.068, 0.96, 1.08), // 50 dB
      part([K + "cloth1.m4a", K + "cloth2.m4a"], 0.04, 0.98, 1.06),
    ], 0.12),
    // The one cue with no real-world referent at all: nothing in a prison yard
    // plays a chime. It is priced as the quiet UI flourish it is, not as an
    // event in the world — 55 dB is a desk bell across a room.
    win: fx([R + "jingle3.mp3", R + "chime1.mp3", R + "chime2.mp3"], 0.095, 0.5), // 55 dB
    doorbell: fx([R + "chime1.mp3", R + "chime2.mp3"], 0.072, 1.2), // 50 dB, behind somebody's door (city/plots.js)
    // the box over a shop's door, once somebody has robbed or broken in (city/shopnight.js, keepers.js, gunstore.js, jewelry.js):
    // placed at the shop, never global. The recording is a tone at full scale for two seconds, 28 dB denser than a punch, so it
    // sits well under its peak on the scale above.
    shopalarm: fx([R + "alarm4.mp3"], 0.075, 2.4),
    // the same bell inside a building that has one (games/police.js: the arch at the door, the desk)
    alarm: fx([R + "alarm4.mp3"], 0.055, 2.4),
    /* NAMES THAT WERE ASKED FOR AND WERE NOT HERE. sfx() says "unmapped" on the console and plays nothing: a crash, a splash, a
       welder's hiss, the thud of a bag, a beeping charge were silent in twelve files. (tools: compare every quoted name in src
       with these keys.) */
    click: fx([R + "click6.mp3", R + "click7.mp3"], 0.062, 0.05),                              // 50 dB
    cloth: fx([K + "cloth1.m4a", K + "cloth2.m4a"], 0.07, 0.08),                               // 40 dB
    paper: layers([part([K + "cloth1.m4a", K + "cloth2.m4a"], 0.05, 1.5, 1.8, 0, { hp: 1800 })], 0.08),      // 35 dB
    thud: layers([part([W + "thud_real.m4a"], 0.12, 0.82, 0.98, 0, { lp: 1400 })], 0.05),      // 75 dB
    land: layers([
      part([W + "thud_real.m4a"], 0.13, 0.74, 0.86, 0, { lp: 900, bass: 3 }),                  // 75 dB: two feet and a man's weight
      part([K + "cloth2.m4a"], 0.05, 0.9, 1.0, 0.03),
    ], 0.2),
    metal_hit: fx([K + "impactMetal_medium_000.m4a", K + "impactMetal_medium_001.m4a", O + "sfx100v2_metal_hit_01.m4a"], 0.15, 0.06),  // 90 dB
    crash: layers([
      part([K + "impactMetal_heavy_000.m4a", K + "impactMetal_heavy_001.m4a"], 0.22, 0.72, 0.86),              // 105 dB
      part([W + "thud_real.m4a"], 0.22, 0.62, 0.74, 0, { lp: 420, bass: 5 }),
      part([K + "impactGlass_medium_000.m4a", K + "impactGlass_medium_001.m4a"], 0.12, 0.86, 1.0, 0.05),
    ], 0.12),
    steam: layers([part([O + "sfx100v2_air_03.m4a", O + "sfx100v2_air_02.m4a"], 0.11, 1.15, 1.35, 0, { hp: 1100 })], 0.12),       // 75 dB
    splash: layers([part([R + "splash1.mp3"], 0.18, 0.92, 1.08)], 0.12),                       // 80 dB
    blip: fx([K + "confirmation_001.m4a"], 0.04, 0.1),                                         // 55 dB: a pump's counter, a charge
    engineOff: layers([
      part([W + "thud_real.m4a"], 0.09, 0.62, 0.70, 0, { lp: 320, bass: 4 }),                  // 70 dB: it shakes itself still
      part([K + "metalLatch.m4a"], 0.03, 0.72, 0.80, 0.14),
    ], 0.4),

    thunder: fx([O + "sfx100v2_thunder_01.m4a"], 0.46, 0.8),           // 120 dB
    /* A STRIKE YOU ARE STANDING NEXT TO. `thunder` is the same energy heard
       after a kilometre of atmosphere has smeared it into a roll; at twenty
       metres none of that smearing has happened yet and what arrives is a
       broadband CRACK off the channel — the rifle-shot report, then the tearing
       hiss of the return strokes, and only then the low end. Re-voiced from
       recordings already in the bank (no new asset): the cannon high-passed
       hard and pitched up for the report, the taser resonance for the electric
       tear, the thunder recording pitched down underneath for the body.
       systems/lightningfx.js plays this AND schedules `thunder` behind it at
       the speed of sound, so a far strike still rolls. 125 dB. */
    thunder_crack: layers([
      part([R + "cannon1.mp3"], 0.60, 1.34, 1.56, 0, { hp: 260, decay: 0.09 }),
      part([R + "resonance2.mp3"], 0.15, 1.70, 1.95, 0.012, { hp: 700 }),
      part([O + "sfx100v2_thunder_01.m4a"], 0.52, 1.05, 1.22, 0.03, { hp: 120 }),
      part([O + "sfx100v2_thunder_01.m4a"], 0.34, 0.50, 0.60, 0.19, { lp: 800, bass: 5 }),
    ], 0.1),
    rumble: fx([O + "sfx100v2_loop_machine_02.m4a", O + "sfx100v2_stones_01.m4a"], 0.24, 0.5), // 100 dB
    collapse: layers([
      part([R + "cannon1.mp3"], 0.25, 0.72, 0.86),                     // 110 dB
      part([O + "sfx100v2_stones_01.m4a", O + "sfx100v2_stones_02.m4a"], 0.24, 0.76, 0.92, 0.05),
    ], 0.25),
    explosion: layers([
      part([R + "cannon1.mp3"], 0.98, 0.82, 0.94),
      part([O + "sfx100v2_stones_03.m4a"], 0.5, 0.72, 0.86, 0.08),
    ], 0.18),
    // Real metallic impact on vehicle / tank steel armor (no cartoon ricochet whine)
    armor_hit: layers([
      part([K + "impactMetal_heavy_000.m4a", K + "impactMetal_heavy_001.m4a", O + "sfx100v2_metal_hit_01.m4a", O + "sfx100v2_metal_hit_02.m4a"], 0.24, 0.86, 1.16, 0, { hp: 320, decay: 0.14 }),
      part([W + "thud_real.m4a"], 0.22, 0.72, 0.94, 0, { lp: 420, bass: 4, decay: 0.09 }),
    ], 0.055),
    // 120 mm tank main gun: sharp muzzle blast crack + deep cannon punch + air wash
    tank_cannon: layers([
      part([R + "cannon1.mp3"], 0.86, 0.76, 0.86, 0, { lp: 2800, bass: 6 }),
      part([R + "cannon1.mp3"], 0.42, 1.38, 1.54, 0, { hp: 650, decay: 0.08 }),
      part([O + "sfx100v2_stones_03.m4a"], 0.28, 0.70, 0.84, 0.04, { lp: 1100, decay: 0.35 }),
    ], 0.25),
    // Rocket/missile motor ignition: pressurized propellant rush + launch pop
    missile_launch: layers([
      part([O + "sfx100v2_air_01.m4a", O + "sfx100v2_air_02.m4a", O + "sfx100v2_air_03.m4a"], 0.34, 0.72, 0.92, 0, { hp: 220, lp: 4200, decay: 0.45 }),
      part([R + "cannon1.mp3"], 0.24, 1.45, 1.65, 0, { hp: 300, lp: 2200, decay: 0.09 }),
    ], 0.14),
    /* One nuclear pressure arrival, not an immediate RPG report plus unrelated
       thunder/rumble clocks. Existing recordings are re-voiced into a short
       broadband crack, the long low positive-phase roar, then local debris.
       Conservative gains plus the master limiter create scale by envelope and
       spectrum, never by hazardous playback level.
       EXCEPTION TO THE SCHEME: 180 dB SPL would put this 5.5 dB ABOVE where it
       plays today, and that raise is refused. Scale here is produced by the
       pressure stage ducking and low-passing the whole world (nuclearShock),
       which is how you say "too loud to hear" without asking the speakers to
       be too loud to hear. */
    nuclear_shock: layers([
      part([R + "cannon1.mp3"], 0.52, 0.56, 0.66, 0,
        { hp: 80, lp: 2600, bass: 4, decay: 0.34 }),
      part([O + "sfx100v2_thunder_01.m4a"], 0.78, 0.58, 0.68, 0.035,
        { lp: 1500, bass: 7 }),
      part([O + "sfx100v2_loop_machine_02.m4a"], 0.40, 0.42, 0.52, 0.14,
        { lp: 520, bass: 9 }),
      part([O + "sfx100v2_stones_01.m4a", O + "sfx100v2_stones_02.m4a"],
        0.30, 0.62, 0.76, 0.72, { lp: 950, bass: 4 }),
    ], 0.65),
    water: fx([O + "sfx100v2_loop_water_02.m4a", O + "sfx100v2_loop_water_03.m4a", R + "splash1.mp3"], 0.1, 0.36), // 60 dB
    wind: fx([O + "sfx100v2_air_01.m4a", O + "sfx100v2_air_02.m4a", O + "sfx100v2_air_03.m4a"], 0.071, 0.26),     // 50 dB
    fire: fx([O + "sfx100v2_misc_37.m4a", O + "sfx100v2_loop_ambient_03.m4a"], 0.14, 0.28),                       // 70 dB
  };

  // Looping beds. Per user direction: NO bullshit background drone / music.
  // The only loops are diegetic, real recordings tied to a game state.
  const LOOPS = {
    wanted_siren: { file: W + "police_siren.m4a", volume: 0.5 },
  };

  let ctx = null;
  let master = null;
  let sfxBus = null;
  let loopBus = null;
  let pressureFilter = null;
  let pressureGain = null;
  let uwFilter = null;
  const buffers = new Map();
  const loading = new Map();
  const failed = new Set();
  const last = new Map();
  const ghostLast = new Map();
  const loopSlots = new Map();

  // tone = optional per-layer voicing: { hp, lp: filter cutoffs Hz,
  // bass: low-shelf dB at 240Hz, decay: clip the sample to this many seconds }.
  function part(files, volume, pitchMin, pitchMax, delay, tone) {
    return { files, volume, pitchMin: pitchMin || 0.96, pitchMax: pitchMax || 1.04, delay: delay || 0, tone: tone || null };
  }
  function layers(parts, cooldown) { return { parts, cooldown: cooldown || 0 }; }
  function fx(files, volume, cooldown) { return layers([part(files, volume)], cooldown); }
  function choose(a) { return a[(Math.random() * a.length) | 0]; }

  function decode(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      const p = ctx.decodeAudioData(arrayBuffer, resolve, reject);
      if (p && typeof p.then === "function") p.then(resolve, reject);
    });
  }
  /* A SOUND IS DECODED AGAIN, NOT KEPT FOR EVER. One second of it is 384 KB, and after an
     hour every cue you had ever heard was still there, 40 to 70 MB of a phone's memory.
     The last twelve megabytes heard stay; one that went is loaded like the first time. */
  const KEEP_B = 12 * 1048576; let heldB = 0;
  const pcm = (b) => (b ? b.length * b.numberOfChannels * 4 : 0);
  function keep(file, buffer) {
    buffers.set(file, buffer); if (!MOBILE_AUDIO) return;
    heldB += pcm(buffer);
    for (const k of buffers.keys()) { if (heldB <= KEEP_B || k === file) break; heldB -= pcm(buffers.get(k)); buffers.delete(k); }
  }
  function heard(file) {
    const b = buffers.get(file); if (b && MOBILE_AUDIO) { buffers.delete(file); buffers.set(file, b); }      // (the last heard is the last to go)
    return b;
  }
  function load(file, attempt) {
    attempt = attempt || 0;
    if (buffers.has(file)) return Promise.resolve(buffers.get(file));
    if (loading.has(file)) return loading.get(file);
    const p = fetch(file).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status + " loading " + file);
      return res.arrayBuffer();
    }).then(decode).then(function (buffer) {
      // On mobile, never pin huge (>15s) uncompressed PCM tracks in WebAudio RAM
      // (a 76s siren decodes to ~29 MB of stereo Float32 PCM).
      if (!(MOBILE_AUDIO && buffer && buffer.duration > 15)) keep(file, buffer);
      failed.delete(file);
      loading.delete(file);
      return buffer;
    }).catch(function (err) {
      loading.delete(file);
      if (attempt < 2) {
        return new Promise(function (resolve) {
          setTimeout(function () { resolve(load(file, attempt + 1)); }, 120 * (attempt + 1));
        });
      }
      failed.add(file);
      console.warn("[audio sample]", err.message || err);
      return null;
    });
    loading.set(file, p);
    return p;
  }
  function allFiles() {
    const files = [];
    Object.keys(BANK).forEach(function (name) {
      BANK[name].parts.forEach(function (p) { p.files.forEach(function (f) { if (files.indexOf(f) < 0) files.push(f); }); });
    });
    Object.keys(LOOPS).forEach(function (name) { const f = LOOPS[name].file; if (files.indexOf(f) < 0) files.push(f); });
    return files;
  }
  function preloadAll() { allFiles().forEach(load); }
  /* WARM, DON'T FLOOD. initAudio() runs on the PLAY press — the same instant
     the 15-30 s synchronous world build starts. preloadAll() used to fire all
     ~77 fetch+decodeAudioData calls right there, so every decoded buffer (PCM
     is ~384 KB per second of audio; disaster_siren alone is 76 s = 29 MB)
     landed in process memory exactly when the world's geometry was peaking,
     and on a phone that was the last straw at "99%". Every cue already
     lazy-loads on a cache miss (playPart / setAudioLoop), so the preload is
     a convenience, not a dependency: run it AFTER the boot meter has let go,
     a few files at a time, and leave the long tracks to load on first use. */
  const WARM_SKIP = /disaster_siren|police_siren/;
  const STREAM_ON_MOBILE = /disaster_siren|police_siren/;
  const WARM_LANES = 3;
  // iOS & mobile devices (owner, 2026-09-01: "a problem repeatedly occurred" on
  // the phone) die at the memory ceiling, and ~100 decoded cues are 40-70 MB of
  // it. On mobile nothing is eagerly pre-warmed: short cues decode on first
  // play and long siren tracks stream via HTMLAudioElement without PCM spikes.
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent || "") ||
    (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1);
  const MOBILE_AUDIO = IOS || !!CBZ.isMobileDevice;
  let warmQueued = false;
  function warmAudioCache() {
    if (warmQueued || MOBILE_AUDIO) return;
    warmQueued = true;
    const files = allFiles().filter(function (f) { return !WARM_SKIP.test(f) && !buffers.has(f); });
    let i = 0;
    function next() {
      if (!ctx) return;
      const g = CBZ.game;
      // the world is still building / the meter is still up: come back later
      if ((g && g.state !== "playing") || (CBZ.bootMeter && CBZ.bootMeter.active())) { setTimeout(next, 400); return; }
      if (i >= files.length) return;
      const f = files[i++];
      load(f).then(function () { setTimeout(next, 40); }, function () { setTimeout(next, 40); });
    }
    for (let lane = 0; lane < WARM_LANES; lane++) setTimeout(next, 600 + lane * 120);
  }
  CBZ.audioPreloadAll = preloadAll;   // tools that want every buffer resident right now
  // The optional gun/car recordings: eager on desktop, lazy on first use on
  // mobile so 16 decodeAudioData jobs never collide with mobile boot.
  function loadSamples() {
    if (MOBILE_AUDIO) return;
    Object.keys(SAMPLES).forEach(loadSample);
  }

  function initAudio() {
    if (ctx) {
      if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume();      // ("suspended"; an iPhone says "interrupted" too)
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -12;
    master.knee.value = 12;
    master.ratio.value = 5;
    master.attack.value = 0.003;
    master.release.value = 0.28;
    master.connect(ctx.destination);
    // Shared hearing/pressure stage. Normally transparent; a nearby nuclear
    // shock briefly ducks and low-passes the whole world, which communicates
    // overload without asking the speakers to reproduce dangerous SPL.
    pressureFilter = ctx.createBiquadFilter();
    pressureFilter.type = "lowpass"; pressureFilter.frequency.value = 22000;
    pressureFilter.Q.value = 0.3;
    pressureGain = ctx.createGain(); pressureGain.gain.value = 1;
    // the head under water: one more lowpass on the whole world mix (sfx AND
    // loops, i.e. the ambience), opened wide in air. CBZ.audioUnderwater.
    uwFilter = ctx.createBiquadFilter();
    uwFilter.type = "lowpass"; uwFilter.frequency.value = 22000; uwFilter.Q.value = 0.5;
    pressureFilter.connect(pressureGain); pressureGain.connect(uwFilter); uwFilter.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.84; sfxBus.connect(pressureFilter);
    loopBus = ctx.createGain(); loopBus.gain.value = 0.72; loopBus.connect(pressureFilter);
    warmAudioCache();
    loadSamples();
    updateWorldLoops();
  }

  // far-field gunfire bus, built ONCE (5 nodes shared by every distant shot):
  // lowpass = air swallows the highs, slap delay = the report bouncing off the
  // blocks between you and the fight. Distant gunfire becomes ambience you can
  // still threat-read by voice, instead of sounding like it's in your ear.
  let farIn = null;
  function ensureFarBus() {
    if (farIn || !ctx || !sfxBus) return;
    farIn = ctx.createGain(); farIn.gain.value = 0.8;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 820; lp.Q.value = 0.4;
    farIn.connect(lp); lp.connect(sfxBus);
    const dl = ctx.createDelay(0.5); dl.delayTime.value = 0.17;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    farIn.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(lp);
  }

  // ---- shared one-time DSP resources (lazy; never rebuilt) -----------------
  let _noiseBuf = null;
  function noiseBuf() {
    if (_noiseBuf) return _noiseBuf;
    const len = (ctx.sampleRate * 1.5) | 0;
    _noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = _noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return _noiseBuf;
  }
  // noise one-shot: random offset into the shared buffer so overlapping shots
  // never correlate (correlated noise layers = audible phasing on auto fire)
  function nsrc(t0, dur) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf();
    s.loop = true;
    s.start(t0, Math.random() * 1.2);
    s.stop(t0 + dur);
    return s;
  }
  // generic one-shot sample player (guns, ignition, horn, skid-stop)
  function playSample(buffer, out, vol, rate, t0) {
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate || 1;
    gain.gain.value = vol;
    src.connect(gain); gain.connect(out);
    src.start(t0 == null ? ctx.currentTime : t0);
    return src;
  }

  // ============================================================
  //  GUNSHOT ENGINE V2 (sample-first, layered synthesis fallback)
  // ============================================================
  // Per-class voice tables. Fields:
  //   sample = SAMPLES key (minus "gun.") tried first
  //   cd     = per-voice cooldown (must sit UNDER the gun's fire interval)
  //   jit    = random pitch jitter per shot (so bursts aren't machine-stamped)
  //   crack  = { g gain, hp highpass Hz, t decay s }      — the 2-4ms snap
  //   body   = { g, f0 -> f1 bandpass sweep over `sweep` s, t total decay, q }
  //   thump  = { g, f0 -> f1 sine drop over t }           — the chest hit
  //   tail   = { g, t }                                    — city-canyon noise
  //   dbl    = shotgun: second staggered body burst
  //   pre    = sniper: tiny pre-crack 14ms before the main report
  const GUNS = {
    shoot_pistol: { sample: "pistol", cd: 0.035, jit: 0.05, vol: 1,
      crack: { g: 0.85, hp: 3400, t: 0.02 },
      body: { g: 0.65, f0: 1500, f1: 400, sweep: 0.04, t: 0.08, q: 1.3 },
      thump: { g: 0.5, f0: 140, f1: 55, t: 0.08 },
      tail: { g: 0.07, t: 0.45 } },
    shoot_deagle: { sample: "deagle", cd: 0.07, jit: 0.05, vol: 1,
      crack: { g: 0.9, hp: 3200, t: 0.022 },
      body: { g: 0.75, f0: 1300, f1: 330, sweep: 0.05, t: 0.1, q: 1.3 },
      thump: { g: 0.9, f0: 165, f1: 42, t: 0.13 },
      tail: { g: 0.09, t: 0.6 } },
    shoot_smg: { sample: "smg", cd: 0.026, jit: 0.07, vol: 1,
      crack: { g: 0.75, hp: 3000, t: 0.018 },
      body: { g: 0.55, f0: 1600, f1: 480, sweep: 0.03, t: 0.05, q: 1.4 },
      thump: { g: 0.35, f0: 130, f1: 60, t: 0.055 },
      tail: { g: 0.03, t: 0.12 } },
    shoot_carbine: { sample: "rifle", cd: 0.04, jit: 0.05, vol: 1,
      crack: { g: 1.0, hp: 3800, t: 0.022 },
      body: { g: 0.6, f0: 1800, f1: 420, sweep: 0.045, t: 0.09, q: 1.5 },
      thump: { g: 0.45, f0: 135, f1: 52, t: 0.09 },
      tail: { g: 0.07, t: 0.55 } },
    shoot_ak47: { sample: "ak47", cd: 0.055, jit: 0.04, vol: 1,
      crack: { g: 0.8, hp: 2600, t: 0.025 },
      body: { g: 0.8, f0: 1000, f1: 240, sweep: 0.07, t: 0.16, q: 1.2 },
      thump: { g: 1.0, f0: 150, f1: 40, t: 0.14 },
      tail: { g: 0.11, t: 1.2 } },
    shoot_shotgun: { sample: "shotgun", cd: 0.12, jit: 0.04, vol: 1, dbl: true,
      crack: { g: 0.7, hp: 2400, t: 0.025 },
      body: { g: 0.9, f0: 900, f1: 220, sweep: 0.06, t: 0.14, q: 1.1 },
      thump: { g: 1.15, f0: 150, f1: 35, t: 0.16 },
      tail: { g: 0.13, t: 1.3 } },
    shoot_sniper: { sample: "sniper", cd: 0.3, jit: 0.03, vol: 1, pre: true,
      crack: { g: 1.1, hp: 3600, t: 0.025 },
      body: { g: 0.95, f0: 1400, f1: 260, sweep: 0.08, t: 0.18, q: 1.2 },
      thump: { g: 1.1, f0: 160, f1: 38, t: 0.16 },
      tail: { g: 0.14, t: 1.4 } },
    shoot_lmg: { sample: "lmg", cd: 0.04, jit: 0.06, vol: 1,
      crack: { g: 0.8, hp: 2700, t: 0.022 },
      body: { g: 0.78, f0: 1050, f1: 260, sweep: 0.06, t: 0.13, q: 1.2 },
      thump: { g: 0.85, f0: 145, f1: 44, t: 0.11 },
      tail: { g: 0.06, t: 0.4 } },
    // generic incoming crack for unknown shooters — a quieter, looser pistol
    report: { sample: "pistol", cd: 0.05, jit: 0.1, vol: 0.78,
      crack: { g: 0.8, hp: 3300, t: 0.02 },
      body: { g: 0.6, f0: 1450, f1: 390, sweep: 0.04, t: 0.08, q: 1.3 },
      thump: { g: 0.45, f0: 138, f1: 55, t: 0.08 },
      tail: { g: 0.06, t: 0.4 } },
  };
  GUNS.shoot = GUNS.shoot_pistol; // bare sfx("shoot") = sidearm default
  /* THE BULLET, NOT THE GUN. A supersonic round passing near you is a dry,
     instantaneous N-wave CRACK (a few ms of broadband shock — no tonal pitch
     sweep, no sine thump, no long tail). Subsonic pass-by is a restrained dry
     air cut, and ricochets are a sharp dry impact tick with a brief damped
     deflection zip (never a 0.38 s cartoon Western whistle). Dedicated
     playBallisticFx() below renders these cleanly instead of synthShot(). */
  GUNS.bullet_snap = { ballistic: "snap", cd: 0.045, ghostCd: 0.075, jit: 0.14, vol: 0.62 };
  GUNS.bullet_whiz = { ballistic: "whiz", cd: 0.055, ghostCd: 0.09, jit: 0.16, vol: 0.36 };
  GUNS.ricochet = { ballistic: "ricochet", cd: 0.08, ghostCd: 0.14, jit: 0.14, vol: 0.46 };

  // every shot — recorded or synthesized, every gun, NPC or player — passes
  // through ONE soft compressor so sustained auto fire stacks without clipping
  let gunIn = null;
  function ensureGunBus() {
    if (gunIn || !ctx || !sfxBus) return;
    gunIn = ctx.createGain(); gunIn.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 10;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    gunIn.connect(comp); comp.connect(sfxBus);
  }

  // INDOOR HOOK: interiors can call CBZ.setGunIndoor(true) to choke the echo
  // tail (a hallway doesn't ring like a street canyon). Synth tails only.
  let gunTailScale = 1;

  function gunCrack(t0, out, c, vol, j) {
    const s = nsrc(t0, c.t + 0.02);
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = c.hp * j;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(c.g * vol, t0);
    gn.gain.linearRampToValueAtTime(0.0001, t0 + c.t);
    s.connect(f); f.connect(gn); gn.connect(out);
    return s;
  }
  function gunBody(t0, out, b, vol, j, f0Mul, gMul) {
    const s = nsrc(t0, b.t + 0.03);
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = b.q;
    f.frequency.setValueAtTime(b.f0 * j * f0Mul, t0);
    // THE gunshot signature: the blast center falls fast — sweep, not static
    f.frequency.exponentialRampToValueAtTime(Math.max(60, b.f1 * j * f0Mul), t0 + b.sweep);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(b.g * vol * gMul, t0 + 0.005);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + b.t);
    s.connect(f); f.connect(gn); gn.connect(out);
  }
  function gunThump(t0, out, th, vol, j) {
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(th.f0 * j, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(28, th.f1 * j), t0 + th.t);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(th.g * vol, t0 + 0.004);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + th.t * 1.35);
    o.connect(gn); gn.connect(out);
    o.start(t0); o.stop(t0 + th.t * 1.35 + 0.05);
  }
  function gunTailNoise(t0, out, dur, gain) {
    const s = nsrc(t0 + 0.01, dur + 0.05);
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 0.5;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(gain, t0 + 0.03);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(gn); gn.connect(out);
  }
  function synthShot(g, t0, out, vol, j, far) {
    let first = null;
    const tm = g.pre ? t0 + 0.014 : t0; // sniper: main report lands after the pre-crack
    if (g.pre) first = gunCrack(t0, out, { g: 0.5, hp: 4200, t: 0.012 }, vol, j);
    const c = gunCrack(tm, out, g.crack, vol, j);
    if (!first) first = c;
    gunBody(tm, out, g.body, vol, j, 1, 1);
    if (g.dbl) gunBody(tm + 0.028, out, g.body, vol, j, 0.75, 0.8); // shotgun's second barrel-burst
    gunThump(tm, out, g.thump, vol, j);
    const tl = g.tail.t * gunTailScale;
    if (tl > 0.05) {
      const tb = !far && tl > 0.3 ? S("gun.tail") : null; // recorded urban echo when we have it
      if (tb) playSample(tb, out, g.tail.g * vol * 2.2, j * (0.95 + Math.random() * 0.1), tm + 0.015);
      else gunTailNoise(tm, out, tl, g.tail.g * vol);
    }
    return first;
  }
  function playBallisticFx(name, g, t0, out, vol, j, debugCaller) {
    let first = null;
    if (g.ballistic === "snap") {
      // Dry supersonic N-wave crack: ultra-short broadband transient, no tonal sweep or sine thump
      const s1 = nsrc(t0, 0.014);
      const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.frequency.value = 2600 * j; f1.Q.value = 0.65;
      const gn1 = ctx.createGain();
      gn1.gain.setValueAtTime(Math.max(0.0001, 0.95 * vol), t0);
      gn1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0055);
      s1.connect(f1); f1.connect(gn1); gn1.connect(out);
      first = s1;
      // Subtle dry air whip directly behind the shock front (18 ms)
      const s2 = nsrc(t0 + 0.002, 0.032);
      const f2 = ctx.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 1350 * j; f2.Q.value = 0.55;
      const gn2 = ctx.createGain();
      gn2.gain.setValueAtTime(0.0001, t0 + 0.002);
      gn2.gain.linearRampToValueAtTime(0.22 * vol, t0 + 0.005);
      gn2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.024);
      s2.connect(f2); f2.connect(gn2); gn2.connect(out);
      debugSoundPlayed(name, "ballistic supersonic crack", t0, debugCaller);
      return first;
    }
    if (g.ballistic === "whiz") {
      // Restrained dry subsonic air cut: wide Q (0.85), brief Doppler ease, zero laser buzz
      const s = nsrc(t0, 0.095);
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.85;
      f.frequency.setValueAtTime(1350 * j, t0);
      f.frequency.exponentialRampToValueAtTime(Math.max(320, 580 * j), t0 + 0.072);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t0);
      gn.gain.linearRampToValueAtTime(0.45 * vol, t0 + 0.015);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
      s.connect(f); f.connect(gn); gn.connect(out);
      debugSoundPlayed(name, "ballistic subsonic air cut", t0, debugCaller);
      return s;
    }
    // Ricochet: real dry metallic impact tick + brief damped deflection zip (no cartoon whine)
    const metalFiles = [K + "impactMetal_light_000.m4a", K + "impactMetal_light_001.m4a", K + "impactMetal_medium_000.m4a"];
    const mf = choose(metalFiles);
    const mb = heard(mf);
    if (mb) {
      first = playSample(mb, out, 0.42 * vol, 1.15 * j, t0);
    } else {
      const s0 = nsrc(t0, 0.018);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 2400 * j;
      const gn0 = ctx.createGain();
      gn0.gain.setValueAtTime(Math.max(0.0001, 0.55 * vol), t0);
      gn0.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.009);
      s0.connect(hp); hp.connect(gn0); gn0.connect(out);
      first = s0;
    }
    const s1 = nsrc(t0 + 0.004, 0.11);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.8;
    bp.frequency.setValueAtTime(2400 * j, t0 + 0.004);
    bp.frequency.exponentialRampToValueAtTime(Math.max(700, 1450 * j), t0 + 0.08);
    const gn1 = ctx.createGain();
    gn1.gain.setValueAtTime(0.0001, t0 + 0.004);
    gn1.gain.linearRampToValueAtTime(0.18 * vol, t0 + 0.012);
    gn1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.088);
    s1.connect(bp); bp.connect(gn1); gn1.connect(out);
    debugSoundPlayed(name, mb ? soundDebugFile(mf) + " + damped zip" : "ballistic dry ricochet", t0, debugCaller);
    return first;
  }
  function playGun(name, g, opts, debugCaller) {
    ensureGunBus();
    const t0 = ctx.currentTime + (opts.delay || 0);
    const vol = g.vol * (opts.volume == null ? 1 : opts.volume);
    // opts.pitch keeps the old weapon-data sfxPitch contract; jit is per-shot
    const j = (opts.pitch || 1) * (1 + (Math.random() * 2 - 1) * g.jit);
    if (g.ballistic) return playBallisticFx(name, g, t0, gunIn, vol, j, debugCaller);
    const far = !!(opts.far && farIn);
    const out = far ? farIn : gunIn;
    if (far) {
      // far fire prefers the dedicated distant-gunfire recording through the
      // muffle+echo bus; missing file = the synth voice takes the same path
      const db = S("gun.distant");
      if (db) {
        const src = playSample(db, out, vol, j * (0.92 + Math.random() * 0.16), t0);
        debugSoundPlayed(name, SAMPLES["gun.distant"] + " (far)", t0, debugCaller);
        return src;
      }
    } else {
      const sb = S("gun." + g.sample);
      if (sb) {
        const src = playSample(sb, out, vol, j, t0);
        debugSoundPlayed(name, SAMPLES["gun." + g.sample], t0, debugCaller);
        return src;
      }
    }
    const src = synthShot(g, t0, out, vol, j, far);
    debugSoundPlayed(name, "procedural gun synth" + (far ? " (far)" : ""), t0, debugCaller);
    return src;
  }

  // ============================================================
  //  CAR ENGINE V2 + TYRE SCREECH (CBZ.carAudio)
  //  city/vehicles.js feeds update(rev, throttle, skid, flavor, shifted)
  //  every driven frame. One persistent rig (built on enter, torn down on
  //  exit/watchdog) — never per-frame node churn.
  //  Two builds, chosen at key-on by what loaded:
  //   sample = idle+rev loop crossfader (see header)  |  synth = pulse-train
  // ============================================================
  // Per-flavor voicing:
  //   idleRPM/maxRPM = the rev band rev∈[0..1.15] maps onto
  //   cyl   = cylinders; synth firing rate = RPM/60 * cyl/2 (4-stroke).
  //           bike cyl=1 -> the half-rate single-cylinder potato-potato
  //   ex/body = exhaust + body formant centers (Hz); q1/q2 their resonance
  //   resp  = response time-constant (sports snaps, truck lumbers)
  //   rate  = sample-mode base playbackRate (bike spins the loops up,
  //           truck drags them down — one pair of loops, five motors)
  //   intake= throttle-gated filtered-noise level; vol = presence
  const ENGINES = {
    sports: { idleRPM: 950, maxRPM: 8400, cyl: 8, vol: 0.26, ex: 165, body: 560, q1: 3.2, q2: 2.4, resp: 0.035, rate: 1.16, intake: 0.5 },
    v12:    { idleRPM: 1050, maxRPM: 9000, cyl: 12, vol: 0.28, ex: 205, body: 720, q1: 3.0, q2: 2.7, resp: 0.026, rate: 1.32, intake: 0.62 },     // twelve small ones: high, smooth, and all lungs
    limo:   { idleRPM: 580, maxRPM: 5800, cyl: 8, vol: 0.12, ex: 84, body: 290, q1: 2.4, q2: 1.6, resp: 0.075, rate: 0.84, intake: 0.16 },     // eight big ones behind three walls: one hears the tyres first
    hyper:  { idleRPM: 1100, maxRPM: 9600, cyl: 12, vol: 0.31, ex: 240, body: 840, q1: 2.7, q2: 3.0, resp: 0.020, rate: 1.44, intake: 0.80 },     // the Saetta: a hand behind one's ears, with nothing between but glass
    hush:   { idleRPM: 520, maxRPM: 5400, cyl: 12, vol: 0.075, ex: 70, body: 230, q1: 1.9, q2: 1.3, resp: 0.090, rate: 0.76, intake: 0.08 },      // the Obelisk: one looks at the needle to know that it runs
    spyder: { idleRPM: 900, maxRPM: 7600, cyl: 12, vol: 0.30, ex: 185, body: 610, q1: 3.6, q2: 3.2, resp: 0.034, rate: 1.22, intake: 0.90 },     // the Lido: a dozen brass trumpets under a thin lid, and no roof
    massif: { idleRPM: 650, maxRPM: 6600, cyl: 8, vol: 0.30, ex: 98, body: 330, q1: 4.0, q2: 2.3, resp: 0.055, rate: 0.88, intake: 0.34 },        // the Massiv: out of both flanks, under the doors
    muscle: { idleRPM: 720, maxRPM: 6200, cyl: 8, vol: 0.32, ex: 105, body: 360, q1: 3.6, q2: 2.2, resp: 0.06, rate: 0.92, intake: 0.4 },
    sedan:  { idleRPM: 820, maxRPM: 6000, cyl: 4, vol: 0.2, ex: 130, body: 430, q1: 3.0, q2: 2.0, resp: 0.05, rate: 1.0, intake: 0.35 },
    truck:  { idleRPM: 620, maxRPM: 4200, cyl: 8, vol: 0.32, ex: 88, body: 300, q1: 3.8, q2: 2.2, resp: 0.085, rate: 0.8, intake: 0.45 },
    bike:   { idleRPM: 1150, maxRPM: 9800, cyl: 1, vol: 0.24, ex: 175, body: 600, q1: 3.0, q2: 2.0, resp: 0.03, rate: 1.34, intake: 0.55 },
  };
  // pulse-train waveshaper curve, built once: a saw in, a ~9%-duty pulse out
  // (mostly -0.1 so the cycle is near zero-mean -> no DC thud into the filters)
  let _pulseCurve = null;
  function pulseCurve() {
    if (_pulseCurve) return _pulseCurve;
    const N = 2048;
    _pulseCurve = new Float32Array(N);
    for (let i = 0; i < N; i++) _pulseCurve[i] = i / (N - 1) > 0.91 ? 1 : -0.1;
    return _pulseCurve;
  }
  let eng = null, engFed = 0, engFlavorKey = "";
  const ENGINE_LP_OFF = 1400;   // Hz: overrun voice cutoff at idle — the muffled lift-off burble
  const ENGINE_LP_ON = 7000;    // Hz added by full throttle — the bark opens right up
  function ignition(t) {
    const sb = S("car.start");
    if (sb) {
      playSample(sb, loopBus, 0.5, 0.96 + Math.random() * 0.08, t);
      debugSoundPlayed("car_start", SAMPLES["car.start"], t);
      return;
    }
    // fallback: a brief starter-motor whirr — a fluttering saw cranking up
    const o = ctx.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(55, t);
    o.frequency.linearRampToValueAtTime(95, t + 0.38);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.05);
    g.gain.setTargetAtTime(0.0001, t + 0.34, 0.05);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 13;
    const lg = ctx.createGain(); lg.gain.value = 0.055;
    lfo.connect(lg); lg.connect(g.gain);
    o.connect(lp); lp.connect(g); g.connect(loopBus);
    o.start(t); lfo.start(t); o.stop(t + 0.5); lfo.stop(t + 0.5);
    debugSoundPlayed("car_start", "procedural starter synth", t);
  }
  function engineStart() {
    if (eng || !ctx || !loopBus || !sfxBus) return;
    const e = { stops: [] };
    e.gain = ctx.createGain(); e.gain.gain.value = 0.0001; e.gain.connect(loopBus);
    e.mix = ctx.createGain(); e.mix.gain.value = 1;
    // LOAD FILTER: an engine on the throttle is bright and barking; the same
    // rpm on the overrun (foot off, the car driving the engine) is muffled and
    // hollow. One lowpass on the whole voice, opened by the throttle.
    e.lp = ctx.createBiquadFilter(); e.lp.type = "lowpass"; e.lp.frequency.value = 2400; e.lp.Q.value = 0.7;
    e.mix.connect(e.lp); e.lp.connect(e.gain);
    const idleB = S("car.idle"), revB = S("car.rev");
    if (idleB && revB) {
      // ---- TWO-LOOP CROSSFADER: both loops always run; RPM rides the rates
      //      and the equal-power mix — the racing-game trick ----
      e.kind = "sample";
      e.gIdle = ctx.createGain(); e.gIdle.gain.value = 0.0001; e.gIdle.connect(e.mix);
      e.srcIdle = ctx.createBufferSource(); e.srcIdle.buffer = idleB; e.srcIdle.loop = true; e.srcIdle.connect(e.gIdle); e.srcIdle.start();
      e.gRev = ctx.createGain(); e.gRev.gain.value = 0.0001; e.gRev.connect(e.mix);
      e.srcRev = ctx.createBufferSource(); e.srcRev.buffer = revB; e.srcRev.loop = true; e.srcRev.connect(e.gRev); e.srcRev.start();
      e.stops.push(e.srcIdle, e.srcRev);
    } else {
      // ---- PULSE-TRAIN: saw at the cylinder-firing rate -> pulse shaper ->
      //      exhaust + body formants + a lowpassed fundamental for weight ----
      e.kind = "synth";
      e.osc = ctx.createOscillator(); e.osc.type = "sawtooth"; e.osc.frequency.value = 55;
      e.shaper = ctx.createWaveShaper(); e.shaper.curve = pulseCurve(); e.shaper.oversample = "2x";
      e.osc.connect(e.shaper);
      e.f1 = ctx.createBiquadFilter(); e.f1.type = "bandpass"; e.f1.frequency.value = 120; e.f1.Q.value = 3.2;
      e.g1 = ctx.createGain(); e.g1.gain.value = 0.9;
      e.shaper.connect(e.f1); e.f1.connect(e.g1); e.g1.connect(e.mix);
      e.f2 = ctx.createBiquadFilter(); e.f2.type = "bandpass"; e.f2.frequency.value = 420; e.f2.Q.value = 2.2;
      e.g2 = ctx.createGain(); e.g2.gain.value = 0.55;
      e.shaper.connect(e.f2); e.f2.connect(e.g2); e.g2.connect(e.mix);
      e.fLo = ctx.createBiquadFilter(); e.fLo.type = "lowpass"; e.fLo.frequency.value = 140;
      e.gLo = ctx.createGain(); e.gLo.gain.value = 0.8;
      e.shaper.connect(e.fLo); e.fLo.connect(e.gLo); e.gLo.connect(e.mix);
      e.osc.start();
      e.stops.push(e.osc);
    }
    // intake hiss: throttle-gated filtered noise — both builds breathe
    e.nz = ctx.createBufferSource(); e.nz.buffer = noiseBuf(); e.nz.loop = true;
    e.nbp = ctx.createBiquadFilter(); e.nbp.type = "bandpass"; e.nbp.frequency.value = 950; e.nbp.Q.value = 0.7;
    e.ng = ctx.createGain(); e.ng.gain.value = 0.0001;
    e.nz.connect(e.nbp); e.nbp.connect(e.ng); e.ng.connect(e.mix);
    e.nz.start();
    e.stops.push(e.nz);
    // tyre screech
    e.skGain = ctx.createGain(); e.skGain.gain.value = 0.0001; e.skGain.connect(sfxBus);
    const scrB = S("car.screech");
    if (scrB) {
      e.skKind = "sample";
      e.skSrc = ctx.createBufferSource(); e.skSrc.buffer = scrB; e.skSrc.loop = true;
      e.skSrc.connect(e.skGain); e.skSrc.start();
      e.stops.push(e.skSrc);
    } else {
      // synth fallback: vibrato saw through a NARROW bandpass, gated so it
      // CHIRPS at slip onset (see engineUpdate) instead of droning
      e.skKind = "synth";
      e.skBp = ctx.createBiquadFilter(); e.skBp.type = "bandpass"; e.skBp.frequency.value = 1500; e.skBp.Q.value = 8;
      e.skBp.connect(e.skGain);
      e.skOsc = ctx.createOscillator(); e.skOsc.type = "sawtooth"; e.skOsc.frequency.value = 1250; e.skOsc.connect(e.skBp);
      e.skLfoGain = ctx.createGain(); e.skLfoGain.gain.value = 90; e.skLfoGain.connect(e.skOsc.frequency);
      e.skLfo = ctx.createOscillator(); e.skLfo.type = "sine"; e.skLfo.frequency.value = 31; e.skLfo.connect(e.skLfoGain);
      e.skOsc.start(); e.skLfo.start();
      e.stops.push(e.skOsc, e.skLfo);
    }
    e.skPrev = 0; e.skChirpAt = 0; e.skidStopAt = 0;
    e.engineDebugged = false; e.skidDebugged = false;
    ignition(ctx.currentTime);
    engFed = performance.now() * 0.001;
    engFlavorKey = "";
    eng = e;
  }
  function engineStop() {
    if (!eng) return;
    const e = eng; eng = null;
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      e.gain.gain.cancelScheduledValues(t);
      e.gain.gain.setTargetAtTime(0.0001, t, 0.07);          // key-off, not a click
      e.skGain.gain.cancelScheduledValues(t);
      e.skGain.gain.setTargetAtTime(0.0001, t, 0.04);
      e.stops.forEach(function (o) { o.stop(t + 0.45); });   // everything dies with the rig
    } catch (err) {}
  }
  function engineUpdate(rev, throttle, skid, flavor, shifted) {
    if (!ctx || ctx.state === "suspended") return;
    if (!eng) engineStart();                                  // first frame at the wheel
    if (!eng) return;
    engFed = performance.now() * 0.001;
    const F = ENGINES[flavor] || ENGINES.sedan;
    const e = eng, t = ctx.currentTime;
    if (!soundDebugEnabled) e.engineDebugged = false;
    if (soundDebugEnabled && !e.engineDebugged) {
      e.engineDebugged = true;
      debugSoundPlayed("car_engine",
        e.kind === "sample"
          ? SAMPLES["car.idle"] + " + " + SAMPLES["car.rev"] + " (" + (flavor || "sedan") + ")"
          : "procedural engine synth (" + (flavor || "sedan") + ")",
        t);
    }
    if (flavor !== engFlavorKey) {                            // retune static voicing once per car class
      engFlavorKey = flavor;
      if (e.kind === "synth") { e.f1.Q.value = F.q1; e.f2.Q.value = F.q2; }
    }
    rev = Math.max(0, Math.min(1.15, rev || 0));
    // throttle may be a pedal position (0..1) or the old 0/1 flag
    const load = Math.max(0, Math.min(1, +throttle || 0));
    if (e.kind === "sample") {
      // equal-power crossfade idle<->rev + both loops' rates riding the revs
      const x = Math.min(1, rev) * Math.PI * 0.5;
      e.gIdle.gain.setTargetAtTime(Math.cos(x), t, F.resp);
      e.gRev.gain.setTargetAtTime(Math.sin(x), t, F.resp);
      // the rev loop spans a wider band than the idle loop: the chassis now
      // hands over a TRUE in-gear rpm (an upshift drops to ~half, not to idle),
      // so the pitch sweep through each gear is what you hear change
      e.srcIdle.playbackRate.setTargetAtTime(F.rate * (0.82 + rev * 0.38 + load * 0.03), t, F.resp);
      e.srcRev.playbackRate.setTargetAtTime(F.rate * (0.76 + rev * 0.62 + load * 0.05), t, F.resp);
    } else {
      // cylinder firing rate: RPM/60 * cyl/2 (4-stroke). The gear-step rev
      // DROP must read as a snap, so the rate constant is clamped tight.
      const rpm = F.idleRPM + rev * (F.maxRPM - F.idleRPM);
      e.osc.frequency.setTargetAtTime((rpm / 60) * F.cyl * 0.5, t, Math.min(F.resp, 0.05));
      e.f1.frequency.setTargetAtTime(F.ex * (1 + rev * 0.45), t, 0.07);
      e.f2.frequency.setTargetAtTime(F.body * (1 + rev * 0.55) + load * 120, t, 0.07);
    }
    e.ng.gain.setTargetAtTime(load * F.intake * (0.35 + rev * 0.65), t, 0.06);
    e.lp.frequency.setTargetAtTime(ENGINE_LP_OFF + rev * 2600 + load * ENGINE_LP_ON, t, 0.06);
    const vol = F.vol * (0.4 + rev * 0.34 + load * 0.28);
    if (shifted) {
      // the gear change: a momentary throttle-cut dip while the "clutch" is in
      e.gain.gain.cancelScheduledValues(t);
      e.gain.gain.setTargetAtTime(vol * 0.3, t, 0.015);
      e.gain.gain.setTargetAtTime(vol, t + 0.08, 0.05);
    } else e.gain.gain.setTargetAtTime(vol, t, 0.07);
    // ---- tyre screech ----
    skid = Math.max(0, Math.min(1, skid || 0));
    const skidOnset = skid >= 0.14 && e.skPrev < 0.14;
    if (!soundDebugEnabled || skid < 0.08) e.skidDebugged = false;
    if (soundDebugEnabled && skid >= 0.14 && !e.skidDebugged) {
      e.skidDebugged = true;
      debugSoundPlayed("car_screech",
        e.skKind === "sample" ? SAMPLES["car.screech"] : "procedural tyre synth", t);
    }
    if (e.skKind === "sample") {
      e.skGain.gain.setTargetAtTime(skid * skid * 0.55, t, skid > 0.05 ? 0.03 : 0.09);
      e.skSrc.playbackRate.setTargetAtTime(0.9 + skid * 0.35, t, 0.06);
    } else {
      // CHIRP, don't drone: a burst at slip onset, occasional re-chirps under
      // a sustained slide, and only a faint bed in between
      const rechirp = skid > 0.3 && engFed > e.skChirpAt + 0.42 && Math.random() < 0.25;
      if (skidOnset || rechirp) {
        e.skChirpAt = engFed;
        e.skBp.frequency.setValueAtTime(1400 + Math.random() * 500 + skid * 300, t);
        e.skGain.gain.cancelScheduledValues(t);
        e.skGain.gain.setValueAtTime(Math.max(0.0001, e.skGain.gain.value), t);
        e.skGain.gain.linearRampToValueAtTime(0.1 + skid * 0.3, t + 0.03);
        e.skGain.gain.setTargetAtTime(skid * skid * 0.05, t + 0.1, 0.09);
      } else {
        e.skGain.gain.setTargetAtTime(skid * skid * 0.05, t, 0.12);
      }
      if (skid > 0.05) e.skOsc.frequency.setTargetAtTime(1250 + skid * 420, t, 0.07);
    }
    // slide released hard -> the recorded "skid to a stop" cap (if we have it)
    if (e.skPrev > 0.45 && skid < 0.1 && engFed > e.skidStopAt + 1.2) {
      e.skidStopAt = engFed;
      const b = S("car.skid_stop");
      if (b) {
        playSample(b, sfxBus, 0.4, 0.96 + Math.random() * 0.08, t);
        debugSoundPlayed("car_skid_stop", SAMPLES["car.skid_stop"], t);
      }
    }
    e.skPrev = skid;
  }

  // ---- HORN: car/horn.m4a, else the two-note synth (real horns are 2 notes)
  function playHorn(opts, debugCaller) {
    const t0 = ctx.currentTime + (opts.delay || 0);
    const vol = opts.volume == null ? 1 : opts.volume; // dist attenuation already applied by sfx()
    const out = opts.far && farIn ? farIn : sfxBus;
    const hb = S("car.horn");
    if (hb) {
      const src = playSample(hb, out, 0.55 * vol, 0.94 + Math.random() * 0.12, t0);
      debugSoundPlayed("horn", SAMPLES["car.horn"] + (opts.far ? " (far)" : ""), t0, debugCaller);
      return src;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.2 * vol, t0 + 0.02);
    g.gain.setValueAtTime(0.2 * vol, t0 + 0.34);
    g.gain.linearRampToValueAtTime(0.0001, t0 + 0.44);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400;
    lp.connect(g); g.connect(out);
    const det = 0.97 + Math.random() * 0.06; // every car's horn is a touch off
    const o1 = ctx.createOscillator(); o1.type = "square"; o1.frequency.value = 440 * det;
    const o2 = ctx.createOscillator(); o2.type = "square"; o2.frequency.value = 554 * det;
    o1.connect(lp); o2.connect(lp);
    o1.start(t0); o2.start(t0); o1.stop(t0 + 0.5); o2.stop(t0 + 0.5);
    debugSoundPlayed("horn", "procedural two-tone horn" + (opts.far ? " (far)" : ""), t0, debugCaller);
    return o1;
  }

  /* A HORN HELD DOWN (somebody lies on it: city/vehicles.js). One voice, the
     nearest car's; fed every frame with how far off it is, and a third of a
     second without being fed it falls silent by itself. null lets go of it. */
  let held = null;
  function hornHold(dist) {
    if (dist == null) { if (held) { const t = ctx.currentTime; held.g.gain.cancelScheduledValues(t); held.g.gain.setTargetAtTime(0.0001, t, 0.05); held.o1.stop(t + 0.4); held.o2.stop(t + 0.4); held = null; } return; }
    if (!ctx || !sfxBus) return;
    const t = ctx.currentTime, k = Math.max(0, 1 - dist / 80);
    if (!held) {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter(), o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      g.gain.value = 0.0001; lp.type = "lowpass"; lp.frequency.value = 1500; o1.type = o2.type = "square"; o1.frequency.value = 415; o2.frequency.value = 523;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(sfxBus); o1.start(); o2.start();
      held = { g: g, o1: o1, o2: o2 };
      debugSoundPlayed("horn", "horn held down", t, "");
    }
    held.g.gain.cancelScheduledValues(t);
    held.g.gain.setTargetAtTime(Math.max(0.0001, 0.17 * k * k), t, 0.03);
    held.g.gain.setTargetAtTime(0.0001, t + 0.33, 0.05);
  }

  function playLoaded(file, buffer, p, opts, onStart) {
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = opts.pitch || (p.pitchMin + Math.random() * (p.pitchMax - p.pitchMin));
    // optional voicing chain (1-2 biquads only on parts that ask for them)
    let head = src;
    const tone = p.tone;
    if (tone) {
      if (tone.hp) { const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = tone.hp; head.connect(f); head = f; }
      if (tone.lp) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = tone.lp; head.connect(f); head = f; }
      if (tone.bass) { const f = ctx.createBiquadFilter(); f.type = "lowshelf"; f.frequency.value = 240; f.gain.value = tone.bass; head.connect(f); head = f; }
    }
    const v = p.volume * (opts.volume == null ? 1 : opts.volume);
    gain.gain.value = v;
    head.connect(gain);
    gain.connect(opts.far && farIn ? farIn : sfxBus);
    const t0 = ctx.currentTime + (opts.delay || 0) + p.delay;
    if (tone && tone.decay) {
      // clipped decay: ramp to silence and stop the source — a crack, not a wash
      gain.gain.setValueAtTime(Math.max(0.0001, v), t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.decay);
      src.start(t0); src.stop(t0 + tone.decay + 0.05);
    } else src.start(t0);
    if (onStart) onStart(t0);
    return src;
  }
  function playStreamed(file, p, opts, onStart) {
    const el = new Audio(file);
    el.preload = "auto";
    const rate = opts.pitch || (p.pitchMin + Math.random() * (p.pitchMax - p.pitchMin));
    try { el.playbackRate = rate; } catch (e) {}
    try { if ("preservesPitch" in el) el.preservesPitch = false; } catch (e) {}
    const v = p.volume * (opts.volume == null ? 1 : opts.volume) * 0.84;
    el.volume = Math.max(0, Math.min(1, v));
    let stopped = false, timer = 0;
    const handle = {
      _streamed: true,
      el: el,
      stop: function () {
        if (stopped) return;
        stopped = true;
        if (timer) { clearTimeout(timer); timer = 0; }
        try { el.pause(); el.currentTime = 0; el.src = ""; } catch (e) {}
      },
    };
    el.addEventListener("ended", function () { try { el.src = ""; } catch (e) {} }, { once: true });
    const startPlay = function () {
      if (stopped) return;
      try {
        const pr = el.play();
        if (pr && typeof pr.catch === "function") pr.catch(function () {});
      } catch (e) {}
      if (onStart) onStart(ctx ? ctx.currentTime : 0);
    };
    const delayMs = Math.max(0, ((opts.delay || 0) + p.delay) * 1000);
    if (delayMs > 4) timer = setTimeout(startPlay, delayMs);
    else startPlay();
    if (opts.onSource) opts.onSource(handle);
    return handle;
  }
  function playPart(p, opts, file, onStart) {
    // Stream long siren/alarm recordings via HTMLAudioElement on mobile so
    // decoding a 76s track never allocates a 29 MB uncompressed PCM buffer.
    if (MOBILE_AUDIO && STREAM_ON_MOBILE.test(file) && typeof Audio === "function") {
      return playStreamed(file, p, opts, onStart);
    }
    const buffer = heard(file);
    if (!buffer) {
      // opts.onSource: a caller that must STOP a long cue (the tornado siren)
      // gets the source even when it starts late, after the decode
      load(file).then(function (ready) { if (ready && ctx) { const src = playLoaded(file, ready, p, opts, onStart); if (opts.onSource) opts.onSource(src); } });
      return null;
    }
    const src = playLoaded(file, buffer, p, opts, onStart);
    if (opts.onSource) opts.onSource(src);
    return src;
  }

  const FAR_DIST = 60; // beyond this, gunfire goes through the muffle+echo bus

  /* ---- THE SOUND CENSUS ----------------------------------------------------
     Always-on counters, one Map row per cue, so "which sound is repeating and
     how often" is a NUMBER any probe can read (tools/sound-census.mjs) instead
     of something you have to sit and listen for. The owner's report — "the
     prison spams one very annoying sound" — was answered in 45 headless
     seconds by this table plus the F8 feed's caller: `punch`, 90 requests per
     minute, standing still, all of them global.

     `global` (a request with NO dist) is the field that matters. A sound with
     no distance is a sound with no place in the world: it plays at full volume
     wherever it happened. That is correct for what YOU do and for what happens
     TO you, and it is a bug for anything else. */
  const auditRows = new Map();
  let auditStart = 0;
  function auditRow(name) {
    let r = auditRows.get(name);
    if (!r) {
      r = { req: 0, global: 0, spatial: 0, world: 0, far: 0, gated: 0, sent: 0 };
      auditRows.set(name, r);
    }
    return r;
  }

  function sfx(name, opts) {
    if (!ctx || !sfxBus) return null;
    if (ctx.state === "suspended") ctx.resume();
    const gun = GUNS[name] || null;
    const horn = name === "horn";
    const entry = gun || horn ? null : BANK[name];
    if (!gun && !horn && !entry) { console.warn("[audio] unmapped sfx:", name); return null; }
    opts = opts || {};
    if (opts.volume == null && opts.vol != null) opts.volume = opts.vol;      // (27 calls say `vol`; they were played at full)
    const row = auditRow(name);
    row.req++;
    if (opts.dist == null) row.global++; else row.spatial++;
    // opts.dist (world units from the player): attenuate with range, and past
    // FAR_DIST swap to the muffled far-field voice — distance IS information.
    if (opts.dist != null) {
      const d = opts.dist;
      // Sirens used to have a binary 70m gate: full-volume in your skull until
      // the source crossed the boundary, then nothing. Give that long-carrying
      // sound its own physical rolloff while leaving the praised gun curve
      // byte-for-byte unchanged. The square makes separation obvious: about
      // half volume at 70m, a quarter at 100m, and effectively gone by 194m.
      const sirenK = Math.max(0, 1 - Math.max(0, d - 14) / 180);
      const att = name === "siren"
        ? sirenK * sirenK
        : (d <= 16 ? 1 : Math.max(0.12, 1 - (d - 16) / 150));
      if (name === "siren" && att <= 0.001) return null;
      opts.volume = (opts.volume == null ? 1 : opts.volume) * att;
      if (d > FAR_DIST) { ensureFarBus(); opts.far = true; }
    }
    const now = performance.now() * 0.001;
    const cd = gun ? gun.cd : horn ? 0.15 : entry.cooldown;
    if (opts.ghost) {
      // Ghost (NPC / ambient) cues keep their own cooldown map so NPC fire never
      // starves the player's own muzzle report, yet squads firing simultaneously
      // cannot stack 10 identical clicks/snaps/gunshots in the same millisecond.
      const gCd = (gun && gun.ghostCd) ? gun.ghostCd : Math.max(cd, 0.055);
      const gPrev = ghostLast.get(name) || -1e9;
      if (!opts.force && now - gPrev < gCd) { row.gated++; return null; }
      ghostLast.set(name, now);
    } else {
      const prev = last.get(name) || -1e9;
      if (!opts.force && now - prev < cd) { row.gated++; return null; }
      last.set(name, now);
    }
    row.sent++;
    const caller = soundDebugEnabled ? soundDebugCaller() : "";
    if (gun) return playGun(name, gun, opts, caller);
    if (horn) return playHorn(opts, caller);

    // Keep the ordinary (debugger-off) hot path allocation-equivalent to the
    // old playback path: pick and launch each part directly. The extra asset list and
    // callback only exist during an explicit sound-review session.
    if (!soundDebugEnabled) {
      let first = null;
      entry.parts.forEach(function (p) {
        const src = playPart(p, opts, choose(p.files), null);
        if (!first) first = src;
      });
      return first;
    }

    const picked = entry.parts.map(function (p) { return { part: p, file: choose(p.files) }; });
    const debugDetail = picked.map(function (x) { return soundDebugFile(x.file); }).join(" + ") +
      (opts.far ? " (far)" : "");
    let debugReported = false;
    function reportStarted(t0) {
      if (debugReported) return;
      debugReported = true;
      debugSoundPlayed(name, debugDetail, t0, caller);
    }
    let first = null;
    picked.forEach(function (x) {
      const src = playPart(x.part, opts, x.file, reportStarted);
      if (!first) first = src;
    });
    return first;
  }

  /* Called at the instant the pressure front reaches the listener. The field
     has already solved distance and peak overpressure, so audio does not invent
     another propagation clock. Multiple simultaneous arrivals share the bank
     cooldown and pressure stage: their physical effects still resolve, while
     the mixer produces one bounded compound report instead of clipping. */
  function nuclearShock(opts) {
    opts = opts || {};
    if (!ctx || !sfxBus) return null;
    const psi = Math.max(0, +opts.psi || 0);
    const src = sfx("nuclear_shock", {
      dist: opts.dist, volume: opts.volume == null ? 1 : opts.volume,
    });
    if (!pressureFilter || !pressureGain || psi < 0.45) return src;

    const strength = Math.max(0, Math.min(1, (psi - 0.45) / 7.5));
    const t = ctx.currentTime;
    const cutoff = 6200 - strength * 5450;
    const dip = 0.82 - strength * 0.48;
    const recover = 1.4 + strength * 5.2;
    try {
      pressureFilter.frequency.cancelScheduledValues(t);
      pressureFilter.frequency.setValueAtTime(Math.max(80, pressureFilter.frequency.value), t);
      pressureFilter.frequency.exponentialRampToValueAtTime(Math.max(700, cutoff), t + 0.025);
      pressureFilter.frequency.exponentialRampToValueAtTime(22000, t + recover);
      pressureGain.gain.cancelScheduledValues(t);
      pressureGain.gain.setValueAtTime(Math.max(0.05, pressureGain.gain.value), t);
      pressureGain.gain.exponentialRampToValueAtTime(Math.max(0.22, dip), t + 0.018);
      pressureGain.gain.exponentialRampToValueAtTime(1, t + recover);
    } catch (e) {}

    // Severe local pressure gets a restrained, decaying ear-ring. Its gain is
    // deliberately tiny and it runs through the limiter; perceived injury is
    // produced by the world ducking around it, not by a loud sine wave.
    if (psi >= 5) {
      try {
        const ring = ctx.createOscillator(), gain = ctx.createGain();
        ring.type = "sine"; ring.frequency.value = 3150 + Math.min(900, psi * 22);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.008 + strength * 0.006, t + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + recover);
        ring.connect(gain); gain.connect(master);
        ring.start(t); ring.stop(t + recover + 0.05);
        debugSoundPlayed("nuclear_hearing", "procedural pressure duck + ear ring", t);
      } catch (e) {}
    }
    return src;
  }

  /* YOUR EARS AFTER A BLAST (city/crashfx.js): the world goes dull and far off
     and a thin tone stands in it, for a few seconds. k 0..1 how near it was. */
  function deafen(k) {
    if (!ctx || !pressureFilter || !pressureGain || !(k > 0.05)) return;
    k = Math.min(1, k);
    const t = ctx.currentTime, back = 2.5 + 6 * k;
    try {
      pressureFilter.frequency.cancelScheduledValues(t); pressureFilter.frequency.setValueAtTime(2600 - 2000 * k, t + 0.09);
      pressureFilter.frequency.setValueAtTime(2600 - 2000 * k, t + 0.09 + back * 0.35); pressureFilter.frequency.exponentialRampToValueAtTime(22000, t + 0.09 + back);
      pressureGain.gain.cancelScheduledValues(t); pressureGain.gain.setValueAtTime(0.75 - 0.4 * k, t + 0.09); pressureGain.gain.exponentialRampToValueAtTime(1, t + 0.09 + back);
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.value = 3400;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.006 + 0.008 * k, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + back);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + back + 0.05);
    } catch (e) {}
  }
  CBZ.audioDeafen = deafen;
  // ---- per-weapon voice for NPC/remote gunfire ------------------------------
  // CBZ.gunVoice(weaponName, dist): plays the right gun voice for whatever the
  // shooter is actually holding (names are the loose actor strings — "Pistol",
  // "AK-47", "smg" — so match by substring). WHY: incoming fire you can classify
  // by EAR is a survival read — an AK bark says "armored money", a pistol crack
  // says "street beef". Slightly quieter than your own muzzle so it reads as
  // incoming, gated on its own cooldown map so a 10-man firefight can't spam.
  function voiceFor(weapon) {
    const w = String(weapon || "").toLowerCase();
    if (w.indexOf("ak") >= 0 || w.indexOf("762") >= 0) return "shoot_ak47";
    if (w.indexOf("shotgun") >= 0 || w.indexOf("12g") >= 0 || w.indexOf("pump") >= 0) return "shoot_shotgun";
    if (w.indexOf("smg") >= 0 || w.indexOf("uzi") >= 0 || w.indexOf("mac1") >= 0 || w.indexOf("mac-1") >= 0) return "shoot_smg";
    if (w.indexOf("sniper") >= 0 || w.indexOf("awp") >= 0 || w.indexOf("50cal") >= 0) return "shoot_sniper";
    if (w.indexOf("lmg") >= 0 || w.indexOf("m249") >= 0 || w.indexOf("minigun") >= 0) return "shoot_lmg";
    if (w.indexOf("deagle") >= 0 || w.indexOf("desert") >= 0 || w.indexOf("magnum") >= 0 || w.indexOf("revolver") >= 0) return "shoot_deagle";
    if (w.indexOf("carbine") >= 0 || w.indexOf("rifle") >= 0 || w.indexOf("m4") >= 0 || w.indexOf("556") >= 0) return "shoot_carbine";
    if (w.indexOf("taser") >= 0) return "shoot_taser";
    if (w.indexOf("rpg") >= 0 || w.indexOf("bazooka") >= 0 || w.indexOf("rocket") >= 0) return "explosion";
    if (w.indexOf("pistol") >= 0 || w.indexOf("sidearm") >= 0 || w.indexOf("9mm") >= 0 || w.indexOf("gun") >= 0) return "shoot_pistol";
    return "report"; // unknown/empty hands-with-a-gun: the generic incoming crack
  }
  const npcLast = new Map();
  const npcOpts = { force: true, ghost: true, volume: 1, dist: null, far: false }; // reused: no per-shot allocation
  function gunVoice(weapon, dist) {
    if (!ctx || !sfxBus) return null;
    const name = voiceFor(weapon);
    const gun = GUNS[name];
    const entry = gun || BANK[name];
    if (!entry) return null;
    const now = performance.now() * 0.001;
    const prev = npcLast.get(name) || -1e9;
    if (now - prev < Math.max(gun ? gun.cd : entry.cooldown, 0.07)) return null;
    npcLast.set(name, now);
    npcOpts.volume = 0.72;
    npcOpts.dist = dist == null ? null : dist;
    npcOpts.far = false;
    return sfx(name, npcOpts);
  }

  function slot(name) {
    let s = loopSlots.get(name);
    if (!s) {
      s = { desired: null, key: null, source: null, gain: null, debugged: false };
      loopSlots.set(name, s);
    }
    return s;
  }
  function stopAudioLoop(name, fade, keepDesired) {
    const s = slot(name);
    if (!keepDesired) s.desired = null;
    if (!s.source) { s.key = null; s.debugged = false; return; }
    const source = s.source, gain = s.gain;
    s.source = null; s.gain = null; s.key = null; s.debugged = false;
    if (source._streamed) {
      try { source.stop(); } catch (e) {}
      return;
    }
    const t = ctx ? ctx.currentTime : 0;
    const f = fade == null ? 0.35 : fade;
    try {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + f);
      source.stop(t + f + 0.03);
    } catch (e) {}
  }
  function setAudioLoop(name, key, volume, rate) {
    if (!ctx || !loopBus || !LOOPS[key]) return;
    const s = slot(name), cfg = LOOPS[key];
    const caller = soundDebugEnabled ? soundDebugCaller() : "";
    s.desired = key;
    if (s.source && s.key === key) {
      const t = ctx.currentTime;
      if (s.source._streamed && s.source.el) {
        const v = (volume == null ? cfg.volume : volume) * 0.72;
        s.source.el.volume = Math.max(0, Math.min(1, v));
        try { s.source.el.playbackRate = rate || 1; } catch (e) {}
      } else {
        s.gain.gain.setTargetAtTime(volume == null ? cfg.volume : volume, t, 0.18);
        s.source.playbackRate.setTargetAtTime(rate || 1, t, 0.12);
      }
      if (!soundDebugEnabled) s.debugged = false;
      else if (!s.debugged) {
        s.debugged = true;
        debugSoundPlayed("loop:" + key, cfg.file, t, caller);
      }
      return;
    }
    stopAudioLoop(name, 0.3, true);
    if (MOBILE_AUDIO && STREAM_ON_MOBILE.test(cfg.file) && typeof Audio === "function") {
      const el = new Audio(cfg.file);
      el.loop = true;
      el.preload = "auto";
      const v = (volume == null ? cfg.volume : volume) * 0.72;
      el.volume = Math.max(0, Math.min(1, v));
      try { el.playbackRate = rate || 1; } catch (e) {}
      try { if ("preservesPitch" in el) el.preservesPitch = false; } catch (e) {}
      const handle = {
        _streamed: true,
        el: el,
        stop: function () { try { el.pause(); el.currentTime = 0; el.src = ""; } catch (e) {} },
      };
      try { const pr = el.play(); if (pr && typeof pr.catch === "function") pr.catch(function () {}); } catch (e) {}
      s.key = key; s.source = handle; s.gain = null;
      s.debugged = soundDebugEnabled;
      debugSoundPlayed("loop:" + key, cfg.file, ctx.currentTime, caller);
      return;
    }
    load(cfg.file).then(function (buffer) {
      if (!buffer || s.desired !== key || s.source || !ctx) return;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buffer; src.loop = true; src.playbackRate.value = rate || 1;
      gain.gain.value = 0.0001;
      src.connect(gain); gain.connect(loopBus); src.start();
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume == null ? cfg.volume : volume), ctx.currentTime + 0.45);
      s.key = key; s.source = src; s.gain = gain;
      s.debugged = soundDebugEnabled;
      debugSoundPlayed("loop:" + key, cfg.file, ctx.currentTime, caller);
    });
  }

  function updateWorldLoops() {
    if (!ctx) return;
    const g = CBZ.game || {};
    const playing = g.state === "playing";
    if (!playing) {
      engineStop();
      stopAudioLoop("wanted");
      return;
    }
    // NO background bed/music — only diegetic, real loops tied to game state.
    // ENGINE VOICE watchdog: city/vehicles.js feeds carAudio.update() every
    // driven frame. If the feed stops for any reason (left the car, died,
    // busted, a mode switch ate the exit hook) the motor must not drone on.
    if (eng && performance.now() * 0.001 - engFed > 0.4) engineStop();
  }

  /* ---- A CROWD: cheer and boo, synthesised --------------------------------
     There is no crowd recording in the bank, so a crowd is built here the way
     the gun and horn fallbacks are: from the shared noise buffer and a few
     oscillators, into sfxBus (so the master, the hush and the pressure stage
     all apply). Three layers, each scaled by how much of it the caller asks
     for, so one call can be a warm cheer with a few boos in it:
       roar   band-passed noise, the whole crowd as one body (bright for a
              cheer, dark for a boo), swelling and settling over ~3 s;
       voices short sawtooth "woo"s gliding UP through a vowel formant for a
              cheer, long low "booo"s sagging DOWN through an "oo" formant;
       claps  sparse high-passed noise ticks (cheer only).
     opts: cheer 0..1, boo 0..1, size (people, sets the voice count), dist
     (m from the listener; the gun curve, then the far muffle past FAR_DIST),
     volume. One crowd at a time: a second call inside 1.2 s is gated. */
  function crowdVoice(opts) {
    if (!ctx || !sfxBus) return false;
    if (ctx.state === "suspended") ctx.resume();
    opts = opts || {};
    const row = auditRow("crowd");
    row.req++;
    let vol = opts.volume == null ? 1 : +opts.volume;
    let out = sfxBus;
    if (opts.dist != null && isFinite(opts.dist)) {
      row.spatial++;
      const d = opts.dist;
      if (d > 240) { row.gated++; return false; }
      vol *= d <= 20 ? 1 : Math.max(0.1, 1 - (d - 20) / 220);
      if (d > FAR_DIST) { ensureFarBus(); if (farIn) { out = farIn; row.far++; } }
    } else row.global++;
    const nowS = performance.now() * 0.001;
    if (!opts.force && nowS - (last.get("crowd") || -1e9) < 1.2) { row.gated++; return false; }
    last.set("crowd", nowS);
    const cheer = Math.max(0, Math.min(1, +opts.cheer || 0));
    const boo = Math.max(0, Math.min(1, +opts.boo || 0));
    if (cheer + boo < 0.02 || vol <= 0.01) { row.gated++; return false; }
    row.sent++;
    const n = Math.max(3, Math.min(14, Math.round((opts.size || 20) / 3)));
    const t0 = ctx.currentTime + 0.03;
    const bus = ctx.createGain(); bus.gain.value = 0.3 * vol; bus.connect(out);
    const R = Math.random;

    // the roar
    function roar(level, f, q, peak, dur) {
      if (level < 0.02) return;
      const src = nsrc(t0, dur + 0.1);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.55 * level, t0 + peak);
      g.gain.setValueAtTime(0.5 * level, t0 + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(bp); bp.connect(g); g.connect(bus);
    }
    roar(cheer, 1150, 0.55, 0.35, 3.0);
    roar(boo, 380, 0.8, 0.5, 3.2);

    // one voice: a sawtooth through a formant bandpass, gliding
    function voice(at, dur, f0, f1, formant, gain) {
      const o = ctx.createOscillator(); o.type = "sawtooth";
      o.frequency.setValueAtTime(f0, at);
      o.frequency.linearRampToValueAtTime(f1, at + dur * 0.6);
      o.frequency.linearRampToValueAtTime(f1 * 0.94, at + dur);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = formant; bp.Q.value = 2.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(gain, at + Math.min(0.12, dur * 0.25));
      g.gain.setValueAtTime(gain * 0.85, at + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(bp); bp.connect(g); g.connect(bus);
      o.start(at); o.stop(at + dur + 0.05);
    }
    const nc = Math.round(n * cheer), nb = Math.round(n * boo);
    for (let i = 0; i < nc; i++) {
      const f = 240 + R() * 300;                               // men and women, a spread of throats
      voice(t0 + 0.1 + R() * 1.1, 0.45 + R() * 0.7, f, f * (1.25 + R() * 0.25), 850 + R() * 600, 0.07);
    }
    for (let i = 0; i < nb; i++) {
      const f = 95 + R() * 110;
      voice(t0 + 0.05 + R() * 0.8, 1.1 + R() * 0.9, f, f * (0.82 + R() * 0.08), 360 + R() * 140, 0.09);
    }

    // claps
    const claps = Math.round(n * 2.2 * cheer);
    for (let i = 0; i < claps; i++) {
      const at = t0 + 0.25 + R() * 2.4;
      const src = nsrc(at, 0.05);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1300 + R() * 900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
      src.connect(hp); hp.connect(g); g.connect(bus);
    }
    if (soundDebugEnabled) {
      debugSoundPlayed("crowd", "procedural crowd cheer " + cheer.toFixed(2) + " boo " + boo.toFixed(2) + (out !== sfxBus ? " (far)" : ""), t0, soundDebugCaller());
    }
    return true;
  }

  CBZ.initAudio = initAudio;
  CBZ.sfx = sfx;
  CBZ.hornHold = hornHold;
  CBZ.crowdVoice = crowdVoice;
  CBZ.crowdVoiceAt = function (x, z, opts) {
    const p = CBZ.player && CBZ.player.pos;
    const o = Object.assign({}, opts || {});
    if (p && isFinite(x) && isFinite(z)) o.dist = Math.hypot(x - p.x, (o.y == null ? p.y || 0 : o.y) - (p.y || 0), z - p.z);
    delete o.y;
    return crowdVoice(o);
  };
  CBZ.nuclearShock = nuclearShock;

  /* ---- A HURT MAN'S BREATH (systems/eyes.js) -------------------------------
     One ragged breath, in or out: band-passed air through the shared noise
     buffer, louder and rougher the closer he is to going under (k 0..1). */
  CBZ.breath = function (k, inhale) {
    if (!ctx || !sfxBus || ctx.state !== "running") return false;
    k = k < 0 ? 0 : k > 1 ? 1 : +k || 0;
    const t = ctx.currentTime;
    const dur = (inhale ? 0.42 : 0.62) + 0.3 * k;
    try {
      const s = nsrc(t, dur + 0.05);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(inhale ? 1250 : 820, t);
      bp.frequency.linearRampToValueAtTime(inhale ? 1700 : 600, t + dur);
      const gn = ctx.createGain();
      const peak = 0.035 + 0.11 * k;
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(peak, t + dur * (inhale ? 0.55 : 0.2));
      gn.gain.linearRampToValueAtTime(0.0001, t + dur);
      s.connect(bp); bp.connect(gn); gn.connect(sfxBus);
    } catch (e) { return false; }
    return true;
  };

  /* ---- A HURT MAN'S HEART (systems/eyes.js) -------------------------------
     One lub-dub: two low sine thumps a short beat apart, louder the closer he
     is to going under (k 0..1). The cue that replaced closing the eyes. */
  CBZ.heartbeat = function (k) {
    if (!ctx || !sfxBus || ctx.state !== "running") return false;
    k = k < 0 ? 0 : k > 1 ? 1 : +k || 0;
    const t0 = ctx.currentTime + 0.01;
    const vol = 0.06 + 0.16 * k;
    try {
      for (let i = 0; i < 2; i++) {
        const t = t0 + i * (0.30 - 0.08 * k);
        const v = i ? vol * 0.7 : vol;
        const o = ctx.createOscillator(); o.type = "sine";
        o.frequency.setValueAtTime(i ? 66 : 58, t);
        o.frequency.exponentialRampToValueAtTime(30, t + 0.14);
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.exponentialRampToValueAtTime(v, t + 0.012);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        o.connect(gn); gn.connect(sfxBus);
        o.start(t); o.stop(t + 0.24);
      }
    } catch (e) { return false; }
    return true;
  };

  /* ---- A DOG (city/dogs.js) -------------------------------------------------
     CBZ.dogVoice(kind, x, z, size): "bark" | "growl" | "yelp" | "whine", at a
     place in the world. Synthesised (the repo carries no dog recordings): a
     bark is a falling saw through a mouth formant over a burst of breath; a
     growl is a low saw shaken by a ~28 Hz flutter; a yelp and a whine are
     voiced glides. `size` is the dog's scale (1 = a shepherd): small dogs
     speak higher. Distance falls off like every other world sound and a
     voice past earshot is never made. */
  const _dogLast = {};
  CBZ.dogVoice = function (kind, x, z, size) {
    if (!ctx || !sfxBus || ctx.state !== "running") return false;
    const p = CBZ.player && CBZ.player.pos;
    if (!p || !isFinite(x) || !isFinite(z)) return false;
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist > 120) return false;
    const nowS = performance.now() * 0.001;
    const gap = kind === "growl" ? 0.5 : 0.09;
    if (_dogLast[kind] && nowS - _dogLast[kind] < gap) return false;
    _dogLast[kind] = nowS;
    const k = Math.max(0.6, Math.min(1.4, +size || 1));
    const att = (dist <= 12 ? 1 : Math.max(0.1, 1 - (dist - 12) / 110)) * 0.5;
    const t = ctx.currentTime + 0.005;
    try {
      const out = ctx.createGain(); out.gain.value = att; out.connect(sfxBus);
      if (kind === "bark") {
        const f0 = (430 + Math.random() * 90) / k;
        const o = ctx.createOscillator(); o.type = "sawtooth";
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.13);
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.6; bp.frequency.setValueAtTime(1100 / k, t);
        bp.frequency.exponentialRampToValueAtTime(650 / k, t + 0.14);
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.55, t + 0.012); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
        o.connect(bp); bp.connect(gn); gn.connect(out); o.start(t); o.stop(t + 0.2);
        const n = nsrc(t, 0.1), nb = ctx.createBiquadFilter(); nb.type = "bandpass"; nb.frequency.value = 1600 / k; nb.Q.value = 0.8;
        const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.25, t + 0.01); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        n.connect(nb); nb.connect(ng); ng.connect(out);
      } else if (kind === "growl") {
        const dur = 0.8 + Math.random() * 0.4;
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(82 / k, t);
        o.frequency.linearRampToValueAtTime(96 / k, t + dur * 0.4); o.frequency.linearRampToValueAtTime(78 / k, t + dur);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 26 + Math.random() * 6;
        const lg = ctx.createGain(); lg.gain.value = 0.18;
        const am = ctx.createGain(); am.gain.value = 0.22;
        lfo.connect(lg); lg.connect(am.gain);
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700 / k; lp.Q.value = 2;
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(1, t + 0.12); gn.gain.linearRampToValueAtTime(0.8, t + dur * 0.7); gn.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(am); am.connect(lp); lp.connect(gn); gn.connect(out);
        o.start(t); o.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
      } else {
        const yelp = kind === "yelp", dur = yelp ? 0.2 : 0.55;
        const f0 = (yelp ? 950 : 680) / k;
        const o = ctx.createOscillator(); o.type = yelp ? "triangle" : "sine";
        o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (yelp ? 1.45 : 1.25), t + dur * 0.35);
        o.frequency.exponentialRampToValueAtTime(f0 * (yelp ? 0.6 : 0.9), t + dur);
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(yelp ? 0.45 : 0.16, t + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(gn); gn.connect(out); o.start(t); o.stop(t + dur + 0.05);
      }
    } catch (e) { return false; }
    return true;
  };

  /* ---- THE HELD BREATH (2026-08-15) ---------------------------------------
     nuclearShock's duck is an impulse that schedules its own recovery; this
     is the other envelope the same pressure stage can make — a duck that
     STAYS until released. The tsunami's stall wears it: while the wave
     stands at the seawall the whole world fades to almost nothing, and the
     crash lands into that silence, which is the oldest trick horror has.
     One stage, two shapes; anything else that needs a held hush (a standoff,
     a held breath underwater) can reuse it. `on` fades slow by default and
     releases FAST, because the release is the hit landing. */
  let hushed = false;
  CBZ.audioHush = function (on, opts) {
    if (!ctx || !pressureGain || !pressureFilter) return false;
    opts = opts || {};
    if (!!on === hushed) return true;
    hushed = !!on;
    const t = ctx.currentTime;
    const fade = opts.fade != null ? +opts.fade : (on ? 0.7 : 0.14);
    try {
      pressureGain.gain.cancelScheduledValues(t);
      pressureGain.gain.setValueAtTime(Math.max(0.05, pressureGain.gain.value), t);
      pressureGain.gain.exponentialRampToValueAtTime(on ? 0.13 : 1, t + fade);
      pressureFilter.frequency.cancelScheduledValues(t);
      pressureFilter.frequency.setValueAtTime(Math.max(80, pressureFilter.frequency.value), t);
      pressureFilter.frequency.exponentialRampToValueAtTime(on ? 1500 : 22000, t + fade);
    } catch (e) {}
    return true;
  };
  /* ---- UNDER THE WATER ---------------------------------------------------
     CBZ.audioUnderwater(k, murk): k 0..1 how far under the ear is (the
     eased muffle of world/water_underwater.js), murk 0..1 how thick the water
     is. The whole world mix goes through one lowpass that closes to ~900 Hz
     in clear water and ~450 Hz in a flood's suspension. Change-gated. */
  let uwLast = -1;
  CBZ.audioUnderwater = function (k, murk) {
    if (!ctx || !uwFilter) return;
    k = k > 0 ? (k > 1 ? 1 : k) : 0;
    const m = murk > 0 ? (murk > 1 ? 1 : murk) : 0;
    const lo = 900 - 450 * m;
    const f = k > 0.002 ? 22000 * Math.pow(lo / 22000, k) : 22000;
    if (Math.abs(f - uwLast) < Math.max(4, uwLast * 0.01)) return;
    uwLast = f;
    try { uwFilter.frequency.setTargetAtTime(f, ctx.currentTime, 0.06); } catch (e) {}
  };

  /* ---- THE TORRENT: what fast flood water sounds like from inside it ------
     CBZ.torrentVoice(level, grind): a held voice, both 0..1, set every frame
     by whoever owns the ear (world/water_underwater.js). Synthesised from the
     shared noise buffer, nothing to load:
       roar   noise through a low band (~120 Hz), slowly surging: the weight
              of the water going past the ears;
       grind  a crackle loop (sparse decaying clicks, built once) through a
              mid band: gravel, glass and wreckage dragged along the bed, its
              own volume lurching.
     Routed AFTER the underwater lowpass (straight to the master), because it
     is already the sound of the water from inside it. Stops its sources a
     couple of seconds after it goes quiet. */
  let tv = null, crackle = null;
  function crackleBuf() {
    if (crackle) return crackle;
    const len = (ctx.sampleRate * 2.2) | 0;
    const b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let n = 0;
    while (n < len) {
      n += (ctx.sampleRate * (0.004 + Math.random() * 0.05)) | 0;
      const amp = 0.25 + Math.random() * 0.75, dec = ctx.sampleRate * (0.002 + Math.random() * 0.012);
      for (let i = 0; i < dec * 4 && n + i < len; i++) d[n + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / dec);
    }
    crackle = b;
    return b;
  }
  function torrentStart() {
    const t = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0.0001; out.connect(master);
    const roar = ctx.createBufferSource(); roar.buffer = noiseBuf(); roar.loop = true;
    const rlp = ctx.createBiquadFilter(); rlp.type = "lowpass"; rlp.frequency.value = 160; rlp.Q.value = 0.9;
    const rg = ctx.createGain(); rg.gain.value = 0;
    roar.connect(rlp); rlp.connect(rg); rg.connect(out);
    const grit = ctx.createBufferSource(); grit.buffer = crackleBuf(); grit.loop = true;
    const gbp = ctx.createBiquadFilter(); gbp.type = "bandpass"; gbp.frequency.value = 700; gbp.Q.value = 0.8;
    const glp = ctx.createBiquadFilter(); glp.type = "lowpass"; glp.frequency.value = 1300;
    const gg = ctx.createGain(); gg.gain.value = 0;
    grit.connect(gbp); gbp.connect(glp); glp.connect(gg); gg.connect(out);
    roar.start(t, Math.random()); grit.start(t, Math.random() * 2);
    tv = { out: out, roar: roar, grit: grit, rg: rg, gg: gg, rlp: rlp, quietT: 0 };
  }
  function torrentStop() {
    if (!tv) return;
    try { tv.roar.stop(); tv.grit.stop(); tv.out.disconnect(); } catch (e) {}
    tv = null;
  }
  CBZ.torrentVoice = function (level, grind) {
    if (!ctx || !master || ctx.state !== "running") return;
    level = level > 0 ? (level > 1 ? 1 : level) : 0;
    grind = grind > 0 ? (grind > 1 ? 1 : grind) : 0;
    if (!tv) { if (level < 0.02) return; torrentStart(); }
    const t = ctx.currentTime;
    if (level < 0.01) {
      if (!tv.quietT) tv.quietT = t;
      else if (t - tv.quietT > 2.5) { torrentStop(); return; }
    } else tv.quietT = 0;
    // the water surges and the wreckage lurches: slow incommensurate swells
    const surge = 0.75 + 0.25 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1.3);
    const lurch = 0.55 + 0.45 * Math.max(0, Math.sin(t * 1.7) * 0.6 + Math.sin(t * 2.9 + 0.8) * 0.4);
    try {
      tv.out.gain.setTargetAtTime(Math.max(0.0001, level * 0.9), t, 0.25);
      tv.rg.gain.setTargetAtTime(0.75 * surge, t, 0.2);
      tv.gg.gain.setTargetAtTime(grind * 0.55 * lurch, t, 0.12);
      tv.rlp.frequency.setTargetAtTime(110 + 90 * level * surge, t, 0.3);
    } catch (e) {}
  };

  // A spatial sound request must name its emitter. This helper deliberately
  // computes distance at the caller boundary rather than turning "wanted" or
  // another abstract state into global audio.
  CBZ.sfxAt = function (name, x, z, opts) {
    const p = CBZ.player && CBZ.player.pos;
    if (!p || !isFinite(x) || !isFinite(z)) return null;
    const o = Object.assign({}, opts || {});
    const y = o.y == null ? p.y : o.y;
    delete o.y;
    o.dist = Math.hypot(x - p.x, y - (p.y || 0), z - p.z);
    return sfx(name, o);
  };
  /* ---- SOMEBODY ELSE'S SOUND — CBZ.worldSfx(name, x, z, opts) -------------
     WHY THIS EXISTS. `CBZ.sfx("punch")` inside an NPC-vs-NPC brawl is a sound
     with no place: the prison yard runs two or three fist fights at any moment,
     each fighter swinging every 0.7 s, and every blow landed at FULL VOLUME in
     the player's skull from anywhere in a 84x110 m compound. Measured standing
     still in mode "escape": 90 punch requests per minute, 100% of them global
     (tools/sound-census.mjs). That is the "annoying sound that keeps
     repeating" — not a bad recording, a good recording with no distance.

     gunVoice() already solved exactly this for NPC gunfire. worldSfx is that
     proven policy generalised to everything else an actor does:

       · past audibility the sound is NOT REQUESTED AT ALL — a fight you cannot
         pick out across the yard is not your business;
       · ONE CUE IS ONE VOICE: the whole world shares a per-cue gap, so ten
         brawlers make a brawl instead of a machine gun;
       · unless the new emitter is meaningfully CLOSER than the one holding the
         gap — the nearest source is the one that means something, so it takes
         the slot instead of being swallowed by a fight across the wire;
       · ghost + force: we did our own gating, and a stranger's fist must never
         eat the cooldown slot the player's own fist is about to need.

     A call site that knows better may override `ref`, `cutoff`, `gap` and
     `volume`; the defaults are what a body impact wants. Rule of thumb for
     choosing between the three surfaces: YOU did it -> CBZ.sfx, it happened TO
     you -> CBZ.sfxAt, SOMEONE ELSE did it -> CBZ.worldSfx.

     A BODY IS NOT A GUNSHOT, so worldSfx does not reuse sfx()'s distance
     curve. That curve is the (praised, untouched) GUN curve — 84% volume still
     at 42 m — because a rifle report really does carry across a city. A fist
     landing on a rib does not: it is a near-field sound. Foley therefore gets
     its own inverse-square rolloff, half volume at WORLD_REF metres, ON TOP of
     the shared curve; and anything landing under WORLD_FLOOR is not requested
     at all. An inaudible sound that still holds the cue's one voice is worse
     than silence — it is silence that also mutes the punch you should hear.
     A louder emitter (a scream, a slammed car door) passes its own `ref`. */
  const WORLD_REF = 8;       // m — where world foley falls to half volume
  const WORLD_FLOOR = 0.06;  // quieter than this is not sent (≈32 m for a fist)
  const WORLD_GAP = 0.3;     // s — the world's floor on repeats of one cue
  const worldLast = new Map();                                        // cue -> {t, dist}
  const worldOpts = { force: true, ghost: true, volume: 1, dist: 0, far: false }; // reused: no per-call allocation
  CBZ.worldSfx = function (name, x, z, opts) {
    if (!ctx || !sfxBus) return null;
    const p = CBZ.player && CBZ.player.pos;
    if (!p || !isFinite(x) || !isFinite(z)) return null;
    opts = opts || {};
    const y = opts.y == null ? p.y : opts.y;
    const d = Math.hypot(x - p.x, (y || 0) - (p.y || 0), z - p.z);
    const row = auditRow(name);
    row.world++;
    const ref = opts.ref == null ? WORLD_REF : opts.ref;
    const near = 1 / (1 + (d / ref) * (d / ref));
    if (near < WORLD_FLOOR || (opts.cutoff != null && d > opts.cutoff)) { row.far++; return null; }
    const now = performance.now() * 0.001;
    const gap = opts.gap == null ? WORLD_GAP : opts.gap;
    const prev = worldLast.get(name);
    if (prev && now - prev.t < gap && !(d < prev.dist * 0.6)) { row.gated++; return null; }
    if (prev) { prev.t = now; prev.dist = d; } else worldLast.set(name, { t: now, dist: d });
    worldOpts.force = true; worldOpts.ghost = true; worldOpts.far = false;
    // half the authored level before distance even applies: a stranger's blow
    // is background, and your own must always read louder than the yard's.
    worldOpts.volume = (opts.volume == null ? 0.5 : opts.volume) * near;
    worldOpts.dist = d;
    return sfx(name, worldOpts);
  };
  /* The census itself. `global` is the ratchet: sounds requested with no place
     in the world. Reset it to time a window (the probe does this after boot, so
     the loading screen's own noise never lands in a gameplay measurement). */
  CBZ.soundAudit = function () {
    const cues = {};
    let req = 0, global = 0, sent = 0, world = 0;
    auditRows.forEach(function (r, k) {
      cues[k] = { req: r.req, global: r.global, spatial: r.spatial, world: r.world, far: r.far, gated: r.gated, sent: r.sent };
      req += r.req; global += r.global; sent += r.sent; world += r.world;
    });
    const seconds = Math.max(0.001, performance.now() * 0.001 - auditStart);
    return { cues: cues, req: req, global: global, sent: sent, world: world, seconds: seconds };
  };
  CBZ.soundAuditReset = function () { auditRows.clear(); worldLast.clear(); auditStart = performance.now() * 0.001; };

  // your car's voice: start on enter, update every driven frame, stop on exit
  CBZ.carAudio = { start: engineStart, stop: engineStop, update: engineUpdate };
  CBZ.gunVoice = gunVoice;
  CBZ.gunVoiceName = voiceFor; // weapon name -> bank voice, for player-fired call sites (full volume via CBZ.sfx)
  CBZ.setGunIndoor = function (v) { gunTailScale = v ? 0.35 : 1; }; // interiors choke the echo tail
  CBZ.getAudioCtx = function () { return ctx; };
  // the one door into the mix for a voice synthesised outside this file:
  // sfxBus -> hush/pressure stage -> master. Anything that builds its own nodes
  // on getAudioCtx() connects HERE, never to ctx.destination (which bypasses
  // the master and every duck).
  CBZ.audioSfxBus = function () { return sfxBus; };
  CBZ.setAudioLoop = setAudioLoop;
  CBZ.stopAudioLoop = stopAudioLoop;
  CBZ.audioManifest = { effects: BANK, loops: LOOPS, guns: GUNS, samples: SAMPLES };
  CBZ.audioStatus = function () {
    return {
      loaded: buffers.size, loading: loading.size, failed: Array.from(failed),
      total: allFiles().length, loops: loopSlots.size,
      samples: samples.size, samplesTotal: Object.keys(SAMPLES).length,
      engine: eng ? eng.kind : null,
    };
  };

  if (CBZ.onAlways) CBZ.onAlways(86, updateWorldLoops);
})();
