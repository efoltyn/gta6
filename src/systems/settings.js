/* ============================================================
   systems/settings.js — PAUSE / SETTINGS panel: performance + NPC
   population controls.

   WHY THIS FILE EXISTS: the pause screen (index.html #pause) was a single
   "Resume" button — no options UI anywhere in the codebase. This adds one,
   injected into the existing #pause card at runtime (same trick
   systems/state.js's ensureStreetsBtn uses for the win screen) so index.html
   never needs editing.

   THE ONE RULE THAT SHAPES EVERYTHING HERE — MP-SAFETY (see GO-LIVE.md):
   this client may be the elected multiplayer sim-host, in which case
   core/loop.js only runs the world sim (NPCs/traffic/physics/crowd) while
   `g.state === "playing"`. Flipping state away from "playing" FREEZES THE
   SHARED WORLD FOR EVERY CONNECTED GUEST, not just the local view. The panel
   must therefore NEVER call CBZ.setState. Opening it only does two things:
   exitPointerLock() (so the OS cursor is free to click sliders) and shows the
   DOM panel — g.state is untouched. To stop camera.js's existing
   pointerlockchange handler from auto-pausing on that exitPointerLock() call,
   we set CBZ.settingsOpen = true BEFORE calling it, and camera.js's
   exemption check (~line 119) was extended to skip setState("paused") while
   that flag is set — exactly the same escape hatch city/phone.js and
   systems/fullmap.js already use via CBZ.cityMenuOpen / CBZ.fullMap.active.
   A dedicated flag is used (not cityMenuOpen) since that flag may carry other
   city-only semantics elsewhere.

   THREE CONTROL TIERS, each honestly labelled per its real constraint
   (see core/quality.js + src/config.js / entities/ambientstate.js):
     1) QUALITY (0..N-1 tier slider + Auto/Manual toggle). Genuinely live:
        core/quality.js's qLevel/applyQuality() are already called every
        adaptive-sampler window, so a manual pick just calls the same
        applyQuality() once and (new) sets CBZ.qualityLocked so the sampler
        leaves it alone. The max selectable tier is capped at the LIVE
        host-aware ceiling (CBZ.qualityTopTier()) so a host can never pick a
        tier the sampler would silently revert.
     Crowd density and total population USED to be sliders here. They were
     developer knobs (render caps and a boot-time headcount), not choices a
     player should make, and a stale total-population override silently beat
     the prison's bed-derived headcount forever. Removed; any value an older
     build saved is wiped on boot (see clearDevOverrides below).

   PERSISTENCE: a dedicated small localStorage key (CBZ_SETTINGS_V1), kept
   separate from the heavy per-world save blob (city/worldstate.js).

   KEY BINDING: [Escape] closes the panel. It is opened through the
   "Settings" button injected into #pause (Escape on the pause card resumes
   the game — systems/state.js resumeGame).

   Exposes: CBZ.settingsOpen (bool flag, see above), CBZ.openSettings(),
   CBZ.closeSettings().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return; // headless-safe (tools/harness.js)
  const g = CBZ.game;

  // ---- persistence ----------------------------------------------------------
  const PREF_KEY = "CBZ_SETTINGS_V1";       // quality tier + auto choice

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      if (!raw) return {};
      const o = JSON.parse(raw);
      return (o && typeof o === "object") ? o : {};
    } catch (e) { return {}; }
  }
  function savePrefs(p) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {}
  }
  let prefs = loadPrefs();

  // The old crowd-density / total-population sliders are gone; wipe what they
  // persisted so a player who once dragged them isn't stuck with the value.
  (function clearDevOverrides() {
    try { localStorage.removeItem("CBZ_POP_OVERRIDE_V1"); } catch (e) {}
    if ("crowdBudget" in prefs) { delete prefs.crowdBudget; savePrefs(prefs); }
  })();

  // ---- apply persisted prefs on THIS boot (the live-applicable ones only) --
  // The newest explicit surface wins. A title preset already loaded by
  // core/quality.js must not be overwritten by an older Settings tier; when no
  // preset exists, restore Settings' Auto/manual choice normally.
  function applyStartupPrefs() {
    let savedPreset = false;
    try { savedPreset = !!localStorage.getItem("cbz_qualityPreset"); } catch (e) {}
    // core/quality.js booted a phone/tablet/weak GPU on its own auto tier
    // because nothing saved was picked on THIS device class; a Settings record
    // from before device tiering must not re-pin it.
    if (CBZ.qualityDeviceAuto) {
      prefs.auto = true;
      savePrefs(prefs);
    } else if (savedPreset) {
      prefs.auto = false;
      prefs.qLevel = CBZ.getQualityLevel ? CBZ.getQualityLevel() : prefs.qLevel;
      savePrefs(prefs);
    } else if (prefs.auto === true) {
      CBZ.qualityLocked = false;
      CBZ.qualityAuto = true;
      if (CBZ.syncQualityPresetUI) CBZ.syncQualityPresetUI();
    } else if (prefs.auto === false && typeof prefs.qLevel === "number" && CBZ.setQualityLevel) {
      CBZ.qualityLocked = true;
      CBZ.setQualityLevel(prefs.qLevel);
    }
  }
  // A title click happens after this module has loaded. Mirror it into the
  // Settings record so a stale manual/Auto value cannot win on the next boot.
  addEventListener("cbzqualitypreset", function (e) {
    const level = e && e.detail && e.detail.level;
    prefs.auto = false;
    if (typeof level === "number") prefs.qLevel = level;
    savePrefs(prefs);
  });
  applyStartupPrefs();
  if (prefs.sound === false && CBZ.setSound) CBZ.setSound(false);

  // ---- quality tier labels ----------------------------------------------
  // Match core/quality.js's QUALITY_LABELS. The title owns three approachable
  // presets; this panel keeps the five-tier expert vocabulary in sync.
  const TIER_LABELS = ["Fastest", "Fast", "Balanced", "High", "Best"];
  function tierLabel(i) { return TIER_LABELS[i] || ("Tier " + i); }

  // ---- DOM --------------------------------------------------------------
  let panel = null, open_ = false;

  function rangeRow(id, label, min, max, step, value, disabled) {
    return "<div class='stg-row'>" +
      "<label for='" + id + "'>" + label + "</label>" +
      "<input type='range' id='" + id + "' min='" + min + "' max='" + max + "' step='" + step + "' value='" + value + "'" + (disabled ? " disabled" : "") + ">" +
      "<span class='stg-val' id='" + id + "Val'></span>" +
      "</div>";
  }

  function checkRow(id, label) { return "<div class='stg-row'><label for='" + id + "'>" + label + "</label><input type='checkbox' id='" + id + "'></div>"; }

  /* HOW HE SITS (owner, Dec 23: tilt and view "should be in settings not fucking buttons"). Kept, and there again after a
     reload: the two views as soon as their files are (the page fetches them late), the tilt at the first touch, because an
     iPhone gives the motion of the phone only to a finger. */
  (function sitAsBefore() {
    if (!("carIn" in prefs) && !("airIn" in prefs) && !prefs.tilt) return;
    let n = 0; const id = setInterval(function () {
      if (!(CBZ.carFpSetView && CBZ.cockpitSetView) && ++n < 240) return; clearInterval(id);
      if (CBZ.carFpSetView && "carIn" in prefs) CBZ.carFpSetView(prefs.carIn); if (CBZ.cockpitSetView && "airIn" in prefs) CBZ.cockpitSetView(prefs.airIn);
    }, 500);
    if (prefs.tilt) document.addEventListener("touchend", function first() { if (!CBZ.touchCarTiltSet) return; document.removeEventListener("touchend", first, true); CBZ.touchCarTiltSet(true); }, true);
  })();

  // ---- ratchet declaration (see CBZ.prisonPromptAudit in interactions.js).
  // act:null = the key glyph is gone but the ACTION already had a touch
  // surface (the panel's own Done button), so a pill would be duplicate chrome.
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "settingsClose", act: null, was: "Close [Esc]", surface: "#stgCloseBtn" }
  );

  function build() {
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = "settingsPanel";

    panel.innerHTML =
      "<div class='stg-head'>" +
        "<div class='stg-title'>SETTINGS</div>" +
        "<div class='stg-hint' id='stgCloseHint'>Close <b>[Esc]</b></div>" +
      "</div>" +
      "<div class='stg-section'>" +
        "<h4>SOUND</h4>" +
        checkRow("stgSound", "Sound") +
        checkRow("stgWords", "Show my words to players with the sound off") +
      "</div>" +
      "<div class='stg-section'>" +
        "<h4>DRIVING AND FLYING</h4>" +
        checkRow("stgCarIn", "See the road from inside the car") +
        checkRow("stgAirIn", "Fly from inside the cockpit") +
        checkRow("stgTilt", "Steer cars by tilting the phone") +
        "<div class='stg-note' id='stgSeatNote'></div>" +
      "</div>" +
      "<div class='stg-section'>" +
        "<h4>PERFORMANCE. QUALITY</h4>" +
        "<div class='stg-row'>" +
          "<label for='stgAuto'>Auto (adaptive)</label>" +
          "<input type='checkbox' id='stgAuto'>" +
        "</div>" +
        rangeRow("stgQuality", "Quality tier", 0, 4, 1, 4, false) +
        "<div class='stg-note' id='stgQualityNote'></div>" +
      "</div>" +
      "<div class='stg-section'>" +
        "<h4>DEBUG</h4>" +
        "<div class='stg-row'>" +
          "<label for='stgDebug'>Red text over people: what the code is doing with their bodies</label>" +
          "<input type='checkbox' id='stgDebug'>" +
        "</div>" +
        "<div class='stg-note' id='stgDebugNote'></div>" +
      "</div>" +
      (CBZ.playLog ? "<div class='stg-section'>" +
        checkRow("stgPlayLog", "Help the developer") +
        "<div class='stg-note' id='stgPlayStatus' aria-live='polite'></div></div>" : "") +
      "<button class='stg-close' id='stgCloseBtn'>Done</button>";

    document.body.appendChild(panel);

    // ---- wire controls ----
    const elAuto = panel.querySelector("#stgAuto");
    const elQ = panel.querySelector("#stgQuality");
    const elQVal = panel.querySelector("#stgQualityVal");
    const elQNote = panel.querySelector("#stgQualityNote");

    function refreshQualityUI() {
      const tierCount = CBZ.qualityTierCount || 5;
      const top = CBZ.qualityTopTier ? CBZ.qualityTopTier() : (tierCount - 1);
      elQ.max = String(tierCount - 1);
      const auto = !CBZ.qualityLocked;
      elAuto.checked = auto;
      elQ.disabled = auto;
      const lvl = Math.min((CBZ.getQualityLevel ? CBZ.getQualityLevel() : (tierCount - 1)), top);
      elQ.value = String(lvl);
      elQVal.textContent = tierLabel(lvl) + (lvl >= top && top < tierCount - 1 ? " (capped)" : "");
      elQNote.textContent = (top < tierCount - 1)
        ? "Hosting multiplayer caps the top tier at " + tierLabel(top) + " right now."
        : "";
    }
    elAuto.addEventListener("change", function () {
      const auto = elAuto.checked;
      CBZ.qualityLocked = !auto;
      // qualityAuto is the pause-slider's pin flag; both gate the sampler, so
      // flipping back to Auto must release BOTH and clear the persisted pin.
      if (auto) {
        CBZ.qualityAuto = true;
        try {
          localStorage.removeItem("cbz_qualityLevel");
          localStorage.removeItem("cbz_qualityPreset");
        } catch (e) {}
      }
      prefs.auto = auto;
      if (!auto) {
        // lock to whatever tier is currently active so flipping to Manual
        // doesn't silently jump the level
        const lvl = CBZ.getQualityLevel ? CBZ.getQualityLevel() : 4;
        if (CBZ.setQualityLevel) CBZ.setQualityLevel(lvl);
        prefs.qLevel = lvl;
      }
      savePrefs(prefs);
      if (CBZ.syncQualityPresetUI) CBZ.syncQualityPresetUI();
      refreshQualityUI();
    });
    elQ.addEventListener("input", function () {
      if (elQ.disabled) return;
      const lvl = parseInt(elQ.value, 10) || 0;
      if (CBZ.setQualityLevel) CBZ.setQualityLevel(lvl);
      prefs.qLevel = CBZ.getQualityLevel ? CBZ.getQualityLevel() : lvl;
      prefs.auto = false;
      savePrefs(prefs);
      refreshQualityUI();
    });
    const elCar = panel.querySelector("#stgCarIn"), elAir = panel.querySelector("#stgAirIn"), elTilt = panel.querySelector("#stgTilt"), elSeatNote = panel.querySelector("#stgSeatNote");
    function refreshSeatUI() {
      elCar.closest(".stg-section").style.display = CBZ.carFpSetView || CBZ.cockpitSetView || CBZ.touchCarTiltSet ? "" : "none";
      elCar.checked = !!(prefs.carIn || (CBZ.carFpActive && CBZ.carFpActive())); elAir.checked = !!(prefs.airIn || (CBZ.cockpitViewActive && CBZ.cockpitViewActive()));
      elTilt.closest(".stg-row").style.display = CBZ.touchMode && CBZ.touchCarTiltSet ? "" : "none";
      const T = CBZ.touchCarTiltState && CBZ.touchCarTiltState(); elTilt.checked = !!(T && T.enabled);
    }
    elCar.addEventListener("change", function () { prefs.carIn = elCar.checked; savePrefs(prefs); if (CBZ.carFpSetView) CBZ.carFpSetView(prefs.carIn); });
    elAir.addEventListener("change", function () { prefs.airIn = elAir.checked; savePrefs(prefs); if (CBZ.cockpitSetView) CBZ.cockpitSetView(prefs.airIn); });
    elTilt.addEventListener("change", function () {
      const want = elTilt.checked; elSeatNote.textContent = "";
      Promise.resolve(CBZ.touchCarTiltSet ? CBZ.touchCarTiltSet(want) : false).then(function (ok) {
        prefs.tilt = !!ok; savePrefs(prefs); elTilt.checked = !!ok;
        if (want && !ok) elSeatNote.textContent = "The phone did not allow it. Let this page use motion and orientation, then try again.";
      });
    });
    // DEBUG (systems/debugview.js): saved, so it is back on after a reload —
    // and config.js reads the saved value at load to keep the file names of
    // the code that moves each body.
    const elDbg = panel.querySelector("#stgDebug");
    const elDbgNote = panel.querySelector("#stgDebugNote");
    // a page without systems/debugview.js (the disaster page) has no debug
    if (!CBZ.debugView) elDbg.closest(".stg-section").style.display = "none";
    function refreshDebugUI() {
      const onNow = !!(CBZ.debugView && CBZ.debugView.on());
      elDbg.checked = onNow;
      elDbgNote.textContent = onNow && !CBZ.debugBoot
        ? "Reload to see the file names of the code moving each body part; until then it shows each updater's order number."
        : "";
    }
    elDbg.addEventListener("change", function () {
      prefs.debug = elDbg.checked;
      savePrefs(prefs);
      if (CBZ.debugView) CBZ.debugView.set(elDbg.checked);
      refreshDebugUI();
    });
    panel.querySelector("#stgCloseBtn").addEventListener("click", close);

    const elSnd = panel.querySelector("#stgSound"), elWords = panel.querySelector("#stgWords"), W = CBZ.netWords;
    function refreshSoundUI() { elSnd.checked = prefs.sound !== false; elWords.closest(".stg-row").style.display = W && W.possible() ? "" : "none"; elWords.checked = !!W && W.allowed() === "yes"; }
    elSnd.addEventListener("change", function () { prefs.sound = elSnd.checked; savePrefs(prefs); if (CBZ.setSound) CBZ.setSound(prefs.sound); });
    elWords.addEventListener("change", function () { W.allowed(elWords.checked); });
    const help = panel.querySelector("#stgPlayLog");
    function refreshLog(){
      if (!help) return;
      help.checked = CBZ.playLog.enabled();
      panel.querySelector("#stgPlayStatus").textContent = help.checked ?
        "Encrypted gameplay, crash and performance logs · " + CBZ.playLog.status() : "Off";
    }
    if (help) help.addEventListener("change",function(){CBZ.playLog.toggle(help.checked); refreshLog();});
    panel._refresh = function () { refreshLog(); refreshSoundUI(); refreshSeatUI(); refreshQualityUI(); refreshDebugUI(); };
    return panel;
  }

  // ---- open / close -----------------------------------------------------
  // Mirrors city/phone.js's open()/close() shape, but uses the dedicated
  // CBZ.settingsOpen flag (see header) instead of cityMenuOpen, and NEVER
  // touches g.state — see the MP-safety note at the top of this file.
  function open() {
    if (open_ || CBZ.settingsOpen) return;
    open_ = true;
    CBZ.settingsOpen = true; // set BEFORE exitPointerLock — camera.js reads this
    build();
    // PRISON_TOUCH_PROMPTS: [Esc] is unactionable on a touchscreen. No pill is
    // needed — the panel's own "Done" button already closes it — so touch is
    // simply pointed at the surface it has. Re-evaluated on every open (the
    // panel's HTML is built once, on first open, which may predate touch).
    const hintEl = panel.querySelector("#stgCloseHint");
    if (hintEl) {
      const ptp = !CBZ.CONFIG || CBZ.CONFIG.PRISON_TOUCH_PROMPTS !== false;
      const touch = !!(CBZ.touchMode || (document.body && document.body.classList.contains("touch")));
      hintEl.innerHTML = ptp && touch ? "Tap <b>Done</b> to close" : "Close <b>[Esc]</b>";
    }
    panel.style.display = "block";
    panel._refresh();
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
  }
  function close() {
    if (!open_) return;
    open_ = false;
    if (panel) panel.style.display = "none";
    CBZ.settingsOpen = false;
    if (CBZ.requestLock && g.state === "playing" && !CBZ.pauseUp) CBZ.requestLock();
  }
  CBZ.openSettings = open;
  CBZ.closeSettings = close;
  if (CBZ.settingsOpen === undefined) CBZ.settingsOpen = false;

  // ---- [Esc] closes the panel ---------------------------------------------
  // It used to also OPEN the panel from the pause card, which made Escape on
  // the pause card do the one thing nobody expects (every other game resumes)
  // and left the keyboard with no way back into the game at all: pause card →
  // Esc → Settings → Esc → pause card, Resume button or nothing. Escape on the
  // pause card now resumes (systems/state.js resumeGame); the panel is reached
  // through its own button.
  addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !open_) return;
    e.preventDefault(); close();
  });

  // ---- inject a "Settings" button into the existing #pause card -----------
  // Same lazy-create-once-then-show pattern as systems/state.js's
  // ensureStreetsBtn for the win screen — index.html is never edited.
  function ensurePauseButton() {
    if (document.getElementById("settingsOpenBtn")) return;
    const resumeBtn = document.getElementById("resumeBtn");
    if (!resumeBtn || !resumeBtn.parentNode) return;
    const btn = document.createElement("button");
    btn.id = "settingsOpenBtn";
    btn.className = resumeBtn.className || "btn";
    btn.textContent = "Settings";
    resumeBtn.parentNode.insertBefore(btn, resumeBtn.nextSibling);
    btn.addEventListener("click", function (e) {
      if (e && e.preventDefault) e.preventDefault();
      open();
    });
  }
  ensurePauseButton();
})();
