/* ============================================================
   systems/survival_interact.js — jail-style contextual interaction
   menu for SURVIVAL mode.

   Mirrors the prison's interaction panel "good logic": when a living
   survivor is within arm's reach in front of you, the same #interact
   panel pops up listing the physical verbs you can do to them, picked
   with the shared option keys (I J K L) or by clicking the rows. It's
   ADDITIVE — the direct controls (LMB punch / RMB shove / E grab) still
   work; this just gives the discoverable menu the user liked in jail.

   The verbs are CBZ.verbs' (systems/verbs.js): who is in reach is asked of
   CBZ.verbs.pick with the verb's OWN reach, so the menu can never offer a
   verb the hands cannot do, and what is offered follows the world in front
   of you (a man over water is thrown IN, over a drop he is thrown OVER,
   against a wall he is slammed). This module is pure UI.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const el = {
    interact: document.getElementById("interact"),
    name: document.getElementById("interactName"),
    note: document.getElementById("interactNote"),
    opts: document.getElementById("interactOpts"),
  };
  if (!el.interact) return;

  const OPT_KEYS = ["i", "j", "k", "l"];   // same 4 interaction slots as every mode

  // verb sets — labels + the call each one fires (the keys map through
  // systems/grapple.js; the rest go to CBZ.verbs directly)
  let tgt = null;                              // the man the card is about
  // THE HANDS' VERB SETS (Grab / Punch / Shove / Tackle, and the swap-in
  // set while you hold somebody) live in systems/handverbs.js now, shared
  // with the prison: one grab, one set of follow-ups, both games.
  // THE WATER'S ONE VERB (owner: "I want climb out placed like" these).
  // city/swim.js used to render the haul-out as a .tpill in the centre-screen
  // prompt band, which is where a walk-up verb belongs and not where a verb you
  // need mid-swim does — both thumbs are already on the stick and DIVE. It is a
  // contextual physical verb on a thing in reach, which is exactly what this
  // dock is for, so it comes here in the same .svbtn grammar as Throw and Grab.
  // The label is swim.js's own (a moored hull says "Climb aboard", because that
  // press ends with you at its helm), so this file never re-decides it.
  const SWIM_VERBS = [
    { label: "Climb out", fn: () => CBZ.citySwimClimbOut && CBZ.citySwimClimbOut() },
  ];
  function swimOffer() {
    const sw = CBZ.citySwimState ? CBZ.citySwimState() : null;
    if (!sw || !sw.swimming || !sw.climb) return null;
    SWIM_VERBS[0].label = sw.climbVerb || "Climb out";
    return SWIM_VERBS;
  }

  let verbs = [], shown = false, cd = 0;
  // verbs that need him at your fist while he is still a few steps off
  // (CBZ.handVerbs near(): the card shows from a look at ~5 m now)
  let off = {};
  const NO_OFF = {};

  // ---- ratchet declaration (see CBZ.prisonPromptAudit in interactions.js).
  // act:null = the key glyph is gone but the ACTION already had a touch
  // surface (#survVerbs), so a second pill would be duplicate chrome.
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "carry", act: null, was: "LMB throws · E sets down", surface: "#survVerbs" }
  );

  // ---- TOUCH: the same verbs as tappable BUTTONS docked by the right-thumb
  //      cluster (left of #tbtns), instead of a floating card you'd have to
  //      reach across the screen for. Desktop keeps the #interact card. The
  //      dock itself (element, rebuild, tap) is CBZ.handVerbs.dock
  //      (systems/handverbs.js), the one copy Gang City docks its hands with
  //      too; this file only decides what goes on it in the disaster game.
  const DK = () => (CBZ.handVerbs && CBZ.handVerbs.dock) || null;
  function renderDock(set, swim) {
    const d = DK();
    if (d) d.show(set, { name: swim ? "" : nameOf(tgt), off: off, swim: swim });
  }
  function hideDock() { const d = DK(); if (d) d.hide(); }

  // who the hands can reach right now: the man you hold, the nearest man on
  // his feet in front (the grab's own reach and cone), or a man already down
  const _T = { set: null };
  function target() {
    // somebody who needs a hand comes before anybody you could hit (entities/survivorlife.js YOUR HANDS)
    const M = CBZ.survLife && CBZ.survLife.mine ? CBZ.survLife.mine() : null;
    if (M === false) { tgt = null; off = NO_OFF; return null; }
    if (M) { tgt = M.t; off = NO_OFF; _T.set = M.set; return _T; }
    const H = CBZ.handVerbs;
    const r = H ? (H.held() || H.near()) : null;
    if (!r) { tgt = null; off = NO_OFF; return null; }
    tgt = r.t; _T.set = r.set; off = r.off || NO_OFF;
    return _T;
  }

  // The desktop card is the person's NAME over the verbs and their keys. The
  // old "SURVIVOR / in reach" header and the one-word subtitles under each
  // verb ("fling", "hold", "hit") labelled what the verb already says; the
  // name does not (owner 2026-09-28: the name always sits above the buttons).
  let cardKey = "";
  function nameOf(t) {
    if (!t) return "";
    const n = t.name || (t.data && t.data.name) || (t.actor && t.actor.name) || "";
    return typeof n === "string" ? n.replace(/^the |^a |^an /, "") : "";
  }
  CBZ.survivalWhoOf = nameOf;
  function keyOf(set) { let k = nameOf(tgt) + "#"; for (let i = 0; i < set.length; i++) k += set[i].label + (off[set[i].id] ? "~" : "") + "|"; return k; }
  function render(set) {
    verbs = set;
    const key = keyOf(set);
    if (key === cardKey) return;              // same card: leave the DOM alone
    cardKey = key;
    const nm = nameOf(tgt);
    if (el.name.textContent !== nm) el.name.textContent = nm;
    if (el.note.textContent) el.note.textContent = "";
    el.opts.innerHTML = verbs.map((v, i) =>
      `<div class="iopt${off[v.id] ? " off" : ""}" data-i="${i}"><span class="ikey">${OPT_KEYS[i].toUpperCase()}</span>` +
      `<span class="ilab">${v.label}</span></div>`).join("");
  }

  function doAction(i) {
    if (cd > 0 || !shown || i >= verbs.length) return;
    if (off[verbs[i].id]) return;              // he is not at your fist yet
    cd = 0.3;
    try { verbs[i].fn(); } catch (e) {}
  }

  el.opts.addEventListener("click", (e) => {
    if (CBZ.game.mode !== "survival") return;          // jail's interact.js owns clicks otherwise
    const row = e.target.closest && e.target.closest(".iopt");
    if (row && row.dataset.i != null) doAction(+row.dataset.i);
  });

  addEventListener("keydown", (e) => {
    if (e.repeat || CBZ.game.mode !== "survival" || !shown) return;
    const i = OPT_KEYS.indexOf(e.key.toLowerCase());
    if (i >= 0) { e.preventDefault(); doAction(i); }
  });

  CBZ.onUpdate(46, function (dt) {
    if (cd > 0) cd -= dt;
    if (CBZ.game.mode !== "survival") return;
    // A MOUNT OWNS THE BODY. grapple.js aims these verbs from a standing
    // human; a player riding an animal (the shark sim's whole game) has no
    // hands free and no ground cone — the panel popping "SURVIVOR · Grab"
    // over a shark closing on a swimmer was pure HUD noise.
    const live = CBZ.game.state === "playing" && !CBZ.player.dead && !CBZ.player._mountedAnimal;
    // THE WATER TAKES PRECEDENCE, and it costs nothing to give it: you cannot
    // grab, punch or shove while you are swimming (grapple.js aims along the
    // ground cone from a body the water owns), so the dock is free, and the one
    // verb the swimmer does have is the one that gets them out. Touch only —
    // swim.js keeps printing "[Space] climb out" for the keyboard, which is
    // where that verb has always lived.
    const swim = (live && CBZ.touchMode) ? swimOffer() : null;
    if (swim) {
      verbs = swim; off = NO_OFF;
      renderDock(swim, true);
      el.interact.classList.remove("show");
      shown = true;
      return;
    }
    const t = live ? target() : null;
    if (!t) { if (shown) { shown = false; cardKey = ""; el.interact.classList.remove("show"); hideDock(); } return; }
    verbs = t.set;
    if (CBZ.touchMode) {
      // touch: tappable verb buttons by the thumb cluster, no reach-across card
      renderDock(verbs, false);
      el.interact.classList.remove("show");
    } else {
      render(verbs);
      el.interact.classList.add("show");
    }
    shown = true;
  });

  CBZ.onAlways(96, function () {
    if (CBZ.game.mode === "survival" && CBZ.game.state !== "playing" && shown) {
      shown = false; cardKey = ""; el.interact.classList.remove("show"); hideDock();
    }
  });
})();
