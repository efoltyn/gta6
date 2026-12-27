/* ============================================================
   systems/reinforcements.js — "Guard reinforcements".

   When the block goes loud for a REAL reason (systems/detection.js
   CBZ.lawSerious: a weapon, an escape, a dead officer, a riot of several
   men, a lockdown) for a sustained beat, the towers radio it in and
   extra officers come down from the corner watchtowers. Never off the
   heat number alone (owner, 2026-11: a fist fight with one screw is not
   a riot). Against you they hunt you; against a riot they go to it.
   We spawn at most ~3 of them, one at a time on a short cooldown,
   each entering from a tower corner ([-30,-8],[30,-8],[30,52]).

   When the cause is gone for a sustained beat the call is stood
   down and the reinforcements we summoned peel off and disappear (group pulled from the scene, geometry/material
   freed, spliced out of CBZ.guards). We ONLY ever touch guards we
   spawned ourselves (tagged ._reinf); the regular patrol roster is
   never disturbed.

   We load AFTER entities/guards.js (need CBZ.spawnGuard), AFTER
   detection.js (heat math) and capture.js (the chase/grab).
   Everything is torn down the instant a new run starts (we watch
   CBZ.game.elapsed fall).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || typeof CBZ.onUpdate !== "function") return;

  const g = CBZ.game;
  if (!g) return;

  // ---- tuning ----------------------------------------------------------
  const CALL_HOLD = 1.6;     // seconds of a live cause before the FIRST wave
  const STAND_HOLD = 4.0;    // seconds with no cause before we recall them
  const MAX_REINF = 3;       // never field more than this many of OUR guards
  const MAX_GUARDS = 16;     // hard ceiling on the whole roster (keep phones happy)
  const SPAWN_CD = 3.2;      // min seconds between successive reinforcement spawns
  const REPRIME_CD = 1.1;    // how often we top up an existing reinforcement's hunt
  const HUNT_SECS = 6.0;     // hunt timer we (re)apply so they keep chasing
  const ENTER_GRACE = 0.45;  // brief "just arrived" window (visual flair only)

  // corner tower spawn points + a bent patrol route that funnels the guard
  // toward the centre lane / exit approach where the player usually runs.
  // half-cones are wide and viewDist long: these are alert responders.
  const SPAWNS = [
    { start: [-30, -8], route: [[-30, -8], [-14, 2], [-6, 22], [-2, 44]] },
    { start: [ 30, -8], route: [[ 30, -8], [ 14, 2], [  6, 22], [ 2, 44]] },
    { start: [ 30, 52], route: [[ 30, 52], [ 16, 44], [ 6, 30], [ 0, 14]] },
  ];
  const REINF_SPEED = 3.9;   // a touch quicker than standard patrols
  const REINF_VIEW = 15;     // sharp eyes
  const REINF_HALF = 0.62;   // generous cone

  // ---- run-local state -------------------------------------------------
  const mine = [];           // ONLY the guards we spawned, in spawn order
  let callT = 0;             // accumulates while the cause is live
  let standT = 0;            // accumulates while there is none
  let spawnCd = 0;           // cooldown gate between spawns
  let reprimeCd = 0;         // cooldown gate for topping up hunt timers
  let nextSlot = 0;          // round-robins through SPAWNS so waves fan out
  let announced = false;     // one-shot "reinforcements!" toast per surge
  // run-reset detection shares CBZ.jailBoost's elapsed watcher (same 0.5
  // epsilon this module always used)
  const pollNewRun = CBZ.jailBoost ? CBZ.jailBoost.newRunWatcher() : null;

  // ---- teardown of a single reinforcement ------------------------------
  // Pull the group from the scene, free its meshes, and remove the guard
  // from the global roster. Defensive throughout: any field may be missing
  // on a half-built or already-cleaned actor.
  function disposeMesh(o) {
    if (!o) return;
    if (o.geometry && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
    const m = o.material;
    if (m) {
      if (Array.isArray(m)) { for (const mm of m) if (mm && mm.dispose) try { mm.dispose(); } catch (e) {} }
      else if (m.dispose) { try { m.dispose(); } catch (e) {} }
    }
  }

  function removeReinf(gd) {
    if (!gd) return;
    // make absolutely sure it can't be doing anything this frame
    gd.hunt = 0; gd.alert = 0; gd.ko = 0; gd.dead = true;
    // Prison outfits mount Gang City's pooled SWAT carrier + helmet on riot
    // responders. Return those pieces through their real pool before this
    // module recursively disposes the ordinary one-shot guard rig.
    if (gd._prisonRiotArmorRig && CBZ.cityArmorDressPed) {
      try { CBZ.cityArmorDressPed(gd, []); } catch (e) {}
      gd._prisonRiotArmorRig = null;
    }
    // release any boost-ledger entries other jail systems hold on this guard
    // (harmless field restore on a rig we're about to free; without it the
    // shared ledger would retain the disposed guard until the next restoreAll)
    if (CBZ.jailBoost) {
      CBZ.jailBoost.restore("difficulty", gd);
      CBZ.jailBoost.restore("lockdown", gd);
    }
    // detach + free the whole rig (recursively walk the group)
    if (gd.group) {
      if (gd.group.parent) gd.group.parent.remove(gd.group);
      else if (CBZ.scene) CBZ.scene.remove(gd.group);
      if (gd.group.traverse) {
        try { gd.group.traverse(disposeMesh); } catch (e) {}
      }
    }
    if (gd.wedge) disposeMesh(gd.wedge);
    // splice out of the global roster (search by identity, never by index)
    if (CBZ.guards) {
      const i = CBZ.guards.indexOf(gd);
      if (i >= 0) CBZ.guards.splice(i, 1);
    }
  }

  // recall EVERY reinforcement we still hold. `walk`: the stand-down in play.
  // Each man walks back to the tower corner he came in by (his own patrol
  // mover, one waypoint) and leaves the world only when nobody can see him
  // (systems/leave.js); before this the whole squad blinked out in the yard.
  // A new run / the win screen / the title is a teardown: at once.
  function recallAll(walk) {
    for (let i = mine.length - 1; i >= 0; i--) {
      const gd = mine[i];
      if (walk && CBZ.leave && gd && !gd.dead && gd.group && gd.start) {
        gd.hunt = 0; gd.alert = 0; gd._chase = null; gd.sus = 0;
        gd.waypoints = [gd.start.clone ? gd.start.clone() : gd.start]; gd.wi = 0;
        LEAVING.push(gd);
        CBZ.leave.go(gd, { drive: false, tag: "prison:reinforcement", remove: function (b) { removeReinf(b); const k = LEAVING.indexOf(b); if (k >= 0) LEAVING.splice(k, 1); } });
      } else removeReinf(gd);
    }
    mine.length = 0;
    if (!walk) {
      for (let i = LEAVING.length - 1; i >= 0; i--) { const gd = LEAVING[i]; if (CBZ.leave) CBZ.leave.cancel(gd); if (!gd.dead) removeReinf(gd); }
      LEAVING.length = 0;
    }
    callT = 0; standT = 0; spawnCd = 0; reprimeCd = 0; announced = false;
  }
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { mine.length = 0; LEAVING.length = 0; });          // (the jail is taken down: core/prisonlazy.js)
  const LEAVING = [];        // stood down, walking back to their tower, not yet out of sight

  // ---- spawn one reinforcement from a tower corner ---------------------
  function spawnOne() {
    if (typeof CBZ.spawnGuard !== "function") return false;
    // respect both our own cap and the overall roster ceiling
    if (countLive() >= MAX_REINF) return false;
    if (CBZ.guards && CBZ.guards.length >= MAX_GUARDS) return false;

    const slot = SPAWNS[nextSlot % SPAWNS.length];
    nextSlot++;

    let gd = null;
    try {
      // CBZ.spawnGuard(waypoints, speed, viewDist, half, opts) — auto-pushed
      // onto CBZ.guards and added to the scene by entities/guards.js.
      gd = CBZ.spawnGuard(slot.route.map((p) => [p[0], p[1]]),
                          REINF_SPEED, REINF_VIEW, REINF_HALF, {});
    } catch (e) { gd = null; }
    if (!gd || !gd.group) return false;

    gd._reinf = true;              // OUR tag — the only guards we ever touch
    gd._enterT = ENTER_GRACE;      // brief arrival flair window
    if (gd.data) gd.data.name = (gd.data.name || "Officer") + " (riot)";
    // make sure it actually starts at the tower corner it radioed from
    if (gd.group.position && gd.group.position.set) {
      gd.group.position.set(slot.start[0], 0, slot.start[1]);
    }
    if (gd.start && gd.start.set) gd.start.set(slot.start[0], 0, slot.start[1]);
    gd.wi = 0;
    // prime the chase when it is you (guards.js reads gd.hunt); a riot is
    // walked to on the next re-prime
    const why = CBZ.lawSerious ? CBZ.lawSerious() : null;
    const notYou = why === "lockdown" && CBZ.lockdown && CBZ.lockdown.audit && !CBZ.lockdown.audit().hunt;
    if (why !== "riot" && !notYou && !(CBZ.lawStandDown && CBZ.lawStandDown())) gd.hunt = HUNT_SECS;
    gd.alert = 0.8;

    mine.push(gd);

    // ---- arrival juice ----
    if (CBZ.shake) { try { CBZ.shake(0.35); } catch (e) {} }
    return true;
  }

  // how many of ours are still alive & on the roster (prune stragglers)
  function countLive() {
    let n = 0;
    for (let i = mine.length - 1; i >= 0; i--) {
      const gd = mine[i];
      // if something else removed/killed it, drop our reference too
      if (!gd || gd.dead || !CBZ.guards || CBZ.guards.indexOf(gd) === -1) {
        mine.splice(i, 1);
        continue;
      }
      n++;
    }
    return n;
  }

  // ---- new-run reset: watch elapsed fall toward 0 ----------------------
  function maybeReset() {
    if (pollNewRun && pollNewRun()) recallAll();  // a fresh run zeroes elapsed
  }

  // ---- main driver (playing only) --------------------------------------
  CBZ.onUpdate(64, function (dt) {
    if (CBZ.game.mode !== "escape") return;   // jail-only — the riot squad never calls into the city
    maybeReset();

    if (spawnCd > 0) spawnCd -= dt;
    if (reprimeCd > 0) reprimeCd -= dt;

    // what they are called for (detection.js); a fist fight is not on the list
    const why = CBZ.lawSerious ? CBZ.lawSerious() : null;
    const hot = why === "weapon" || why === "escape" || why === "killing" || why === "riot" || why === "lockdown";
    const riot = why === "riot" && CBZ.lawRiotAt ? CBZ.lawRiotAt() : null;
    // (a lockdown that was not about you does not send them after you either)
    const notYou = why === "lockdown" && CBZ.lockdown && CBZ.lockdown.audit && !CBZ.lockdown.audit().hunt;
    const onPlayer = hot && !riot && !notYou && !(CBZ.lawStandDown && CBZ.lawStandDown());
    const live = countLive();             // also prunes dead/removed refs

    // ---- decay arrival-grace timers ----
    if (live) {
      for (let i = 0; i < mine.length; i++) {
        const gd = mine[i];
        if (gd && gd._enterT > 0) gd._enterT -= dt;
      }
    }

    // ---- A REAL CAUSE: build the call timer, then send waves ----
    if (hot) {
      standT = 0;                          // any high reading cancels stand-down
      callT += dt;
      if (callT >= CALL_HOLD) {
        // try to add one more responder when off cooldown and under cap
        if (spawnCd <= 0 && live < MAX_REINF &&
            (!CBZ.guards || CBZ.guards.length < MAX_GUARDS)) {
          if (spawnOne()) {
            spawnCd = SPAWN_CD;
            // NO TOAST. The surge announces itself diegetically: guards vault
            // out of the tower corners and converge. A "REINFORCEMENTS!"
            // banner over that is the game narrating what the player can
            // already see. `announced` still latches so the run-reset path
            // below keeps its one-shot-per-surge shape.
            announced = true;
          }
        }
      }
    } else {
      // the cause is gone: stop building toward new waves
      callT = 0;
    }

    // ---- keep the squad on it while the cause is live ----
    // detection.js only re-primes guards it can see; our responders should
    // doggedly converge even around corners, so we top up their hunt timer
    // on a cheap cooldown as long as the situation is still hot.
    if (live && hot && reprimeCd <= 0) {
      reprimeCd = REPRIME_CD;
      for (let i = 0; i < mine.length; i++) {
        const gd = mine[i];
        if (!gd || gd.dead || gd.ko > 0 || gd._yardCase || gd._escort) continue;
        if (riot) {
          // a riot is not you: they go to it, and the yard law takes the men
          if (!(gd.investigate && gd.investigate.type === "riot")) {
            gd.investigate = { x: riot.x, z: riot.z, t: 8, scan: 0, type: "riot", looking: false, npts: 2 };
          }
        } else if (onPlayer && gd.hunt <= HUNT_SECS * 0.4) gd.hunt = HUNT_SECS; // refresh before it lapses
      }
    }

    // ---- LOW HEAT: build the stand-down timer, then recall everyone ----
    if (live) {
      if (!hot) {
        standT += dt;
        if (standT >= STAND_HOLD) {
          recallAll(true);
          // NO HINT either — the squad walking off IS the stand-down.
        }
      } else {
        standT = 0;                        // still live — hold the line
      }
    } else {
      // nobody fielded: nothing to recall, and let the surge announce again
      standT = 0; announced = false;
    }
  });

  // ---- safety net: if we ever leave 'playing' without a reset (e.g. a win
  // screen), make sure our extras don't linger into the next session. Rides
  // CBZ.jailBoost's shared state-exit dispatcher (onUpdate only fires while
  // playing): on WIN or back to TITLE, clear our reinforcements — a fresh
  // run will resetGame() anyway, but this keeps the win screen's scene clean.
  if (CBZ.jailBoost) CBZ.jailBoost.onStateExit(function () { recallAll(); }, ["won", "title"]);

  // tiny read-only hook for debugging / other systems
  CBZ.reinforcements = {
    get count() { return mine.length; },
    get capacity() { return MAX_REINF; },
  };
})();
