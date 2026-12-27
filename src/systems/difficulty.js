/* ============================================================
   systems/difficulty.js — "Difficulty ramp".

   The prison gets meaner the longer you stay loose. Over the first
   ~4 minutes of a run we smoothly crank every guard's eyesight
   (viewDist) and pace (speed) up to ~+35%, let heat cool a touch
   slower, and — to break up the memorise-the-route exploit — every
   so often a patrolling guard stops and looks over his shoulders. The creep is meant to be FELT — a guard
   seeing you from further out than he did ten minutes ago IS the readout.
   It used to also narrate itself in five toasts; those are deleted (see
   the block below the tuning constants).

   Everything is restored to the stored base the instant a new run
   starts (we watch CBZ.game.elapsed fall back toward 0) and also if
   we ever leave the 'playing' state (win / pause-to-title), so a
   guard is never left frozen mid-scan on a menu screen.

   This file only holds the numbers: guards.js plays the look round on
   a patrol, and detection.js cools the heat at the rate it reads here.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || typeof CBZ.onUpdate !== "function") return; // never throw at load
  const g = CBZ.game;
  if (!g) return;

  // ---- tuning ----
  const RAMP_SECS = 240;     // ~4 minutes to reach full difficulty
  const MAX_BOOST = 0.35;    // +35% to viewDist and speed at full ramp
  const TIERS = 5;           // how many steps the ramp is read out in (debug hook only)
  const COOL_SLOW = 0.55;    // at full ramp, heat cools this much slower (detection.js reads it below)

  // scan pacing (only kicks in once the ramp is meaningfully up)
  const SCAN_MIN_RAMP = 0.18;   // no scanning during the easy opening
  const SCAN_CHANCE = 0.10;     // per eligible check, chance a guard starts a scan
  const SCAN_CHECK_CD = 1.6;    // seconds between scan-start dice rolls (cheap throttle)
  const SCAN_DUR_MIN = 2.6;     // stop, one shoulder, the other, and on
  const SCAN_DUR_MAX = 3.8;

  // ---- run-local state ----
  let ramp = 0;                 // smooth 0..1 difficulty
  let scanRollT = 0;            // throttle for picking a scanner
  // run-reset detection shares CBZ.jailBoost's elapsed watcher (same 0.5
  // epsilon this module always used)
  const pollNewRun = CBZ.jailBoost ? CBZ.jailBoost.newRunWatcher() : null;

  // single shared rng (seeded econ rng if present, else Math.random) so the
  // hot path never allocates a fresh closure per frame.
  const rng = (CBZ.econ && typeof CBZ.econ.rng === "function")
    ? function () { return CBZ.econ.rng(); }
    : Math.random;

  // ---- per-guard base capture / restore ----
  // Bases live in the shared CBZ.jailBoost ledger (entities/guards.js) under
  // the "difficulty" tag. scale() stores the natural patrol values ONCE, the
  // first time it touches a guard, and recomputes from that snapshot every
  // call — repeated frames never compound, and reinforcement guards spawned
  // mid-run are captured the frame they appear, from THEIR own natural
  // values. restoreAll puts every stored base back and empties the ledger.
  function restoreAll() {
    if (CBZ.jailBoost) CBZ.jailBoost.restoreAll("difficulty");
    if (CBZ.guards) for (const gd of CBZ.guards) gd._scan = null;
  }

  // ---- reset handling: watch elapsed drop toward 0 ----
  function maybeReset() {
    // a fresh run zeroes elapsed; any meaningful backward jump is a reset.
    if (pollNewRun && pollNewRun()) {
      ramp = 0; scanRollT = 0;
      restoreAll();
    }
  }

  // ---- the difficulty curve: smooth ease toward 1 over RAMP_SECS ----
  function computeRamp(e) {
    let t = e / RAMP_SECS;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    // smoothstep so it eases in gently and tops out softly (no hard cap snap)
    return t * t * (3 - 2 * t);
  }

  /* ---- 2026-08-05: THE TIER TOAST IS DELETED, NOT RE-SCOPED ---------------
     OWNER: "It says the guards are getting restless. And I get those pop ups
     when I'm playing gun game and natural disaster game, not even just when
     I'm playing the jail game. And first of all, that pop up should never
     exist anyway in any game. It's so stupid, and it means nothing."

     Five strings ("The block is settling in for a long shift…", "The guards
     are getting restless.", "Patrols sharpen up", "Lockdown footing.",
     "Maximum vigilance") fired from `checkTier` whenever `ramp` crossed a
     fifth. They are gone, along with `checkTier` and the `tier` counter, which
     existed for nothing else.

     WHY DELETE RATHER THAN ADD A THIRD MODE TO THE LIST. The toast had already
     been scoped twice — `mode === "city"` returned early right here, and
     `mode === "survival"` returned early in the driver — and it still reached
     the owner in two modes. That is the tell: an allowlist that has been
     patched once per complaint is not converging on the right rule, because
     there is no mode where the line is right. It is a system announcing its
     own internal state in prison voice, which is the fourth wall whichever
     arena you are standing in, and "the guards are getting restless" describes
     nothing a player can see, do, or act on differently. A narrator for a
     number is not a why.

     THE RAMP ITSELF IS UNTOUCHED and still very real: guards keep climbing to
     +35% viewDist and speed over RAMP_SECS, cooling still slows, patrols still
     stop and sweep. That difficulty is meant to be FELT — a guard spotting you
     from further out is the readout — and it never needed a caption. */

  // ---- a look round ----
  /* On his round a screw stops now and then and looks behind him. This only
     picks who and when; entities/guards.js plays it, inside his own patrol, so
     anything more pressing simply outranks it. (It used to be done from here:
     his body pinned to a spot and spun side to side after his own legs had
     moved him, and it did it to a man in the middle of an escort as well.) */
  function onHisRound(gd) {
    return !gd.dead && !(gd.ko > 0) && !gd.asleep && !(gd.hunt > 0) && !(gd.alert > 0) && !(gd.bribed > 0) && !(gd.pause > 0) &&
      !gd._scan && !gd._escort && !gd._yardCase && !gd._snitchTask && !gd._returning && !(gd.investigate && gd.investigate.t > 0) &&
      gd.group && gd.group.visible && gd.waypoints && gd.waypoints.length > 1;
  }
  function pickLook(dt) {
    if (!CBZ.guards || ramp < SCAN_MIN_RAMP) return;     // none of it early on
    scanRollT -= dt;
    if (scanRollT > 0) return;
    scanRollT = SCAN_CHECK_CD;
    if (rng() >= SCAN_CHANCE * (0.4 + 0.6 * ramp)) return;
    let pick = null, n = 0;
    for (const gd of CBZ.guards) if (onHisRound(gd) && rng() < 1 / ++n) pick = gd;
    if (pick) pick._scan = { at: g.elapsed || 0, dur: SCAN_DUR_MIN + rng() * (SCAN_DUR_MAX - SCAN_DUR_MIN), yaw: pick.group.rotation.y, side: rng() < 0.5 ? 1 : -1 };
  }

  // ---- main per-frame driver (playing only) ----
  CBZ.onUpdate(62, function (dt) {
    if (CBZ.islandModeOn(g.mode)) return;   // the prison difficulty curve has no guards to sharpen on the island
    maybeReset();

    ramp = computeRamp(g.elapsed || 0);

    // make sure every guard (including any spawned mid-run) has a stored base,
    // then apply the current boost from that base (scale() = snapshot-once +
    // recompute-from-base, so this is safe to run every frame).
    const mult = 1 + MAX_BOOST * ramp;
    if (CBZ.guards && CBZ.jailBoost) {
      for (const gd of CBZ.guards) {
        CBZ.jailBoost.scale("difficulty", gd, { viewDist: mult, speed: mult });
      }
    }

    pickLook(dt);
  });

  // ---- safety net: if we leave 'playing' without a reset (win screen, or a
  // pause that later drops back to title), make sure no guard is left boosted
  // or frozen mid-scan. onUpdate only fires while playing, so we ride
  // CBZ.jailBoost's shared state-exit dispatcher (one onAlways(91) for every
  // jail system instead of a private lastState copy each). A fresh run's
  // resetGame() does NOT touch guard viewDist/speed, so this restore is what
  // keeps the next run from inheriting a stale boost. ----
  if (CBZ.jailBoost) CBZ.jailBoost.onStateExit(function () { restoreAll(); });

  // expose a tiny read-only hook for other systems / debugging
  CBZ.difficulty = {
    get ramp() { return ramp; },
    get multiplier() { return 1 + MAX_BOOST * ramp; },
    // what is left of the heat's own cooling rate (systems/detection.js)
    get cooling() { return g.invuln > 0 ? 1 : 1 - COOL_SLOW * ramp; },
    // derived, not stored — the counter it used to read existed only to stop
    // the deleted toast firing twice for one step.
    get tier() { return Math.min(TIERS, Math.floor(ramp * TIERS + 0.0001)); },
  };
})();
