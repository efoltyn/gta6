/* ============================================================
   systems/interactions.js — the door, breaker box, security cameras,
   ventilation (unscrew the grille, crawl the duct), and win check (the plan in systems/escapeplan.js signs
   off on crawls and wins; it also owns the keycard now). (Cigarette-pack
   pickups used to live here too — that block is now the "coin"
   prop type in systems/proptypes.js / entities/coins.js, the F3
   proof that a migrated object type sheds its dedicated block here.)
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  // CBZ.door (world/door.js) is read at call time: the prison is built
  // lazily (core/prisonlazy.js), long after this file parses.
  const { player, el } = CBZ;
  const g = CBZ.game;

  const fadeEl = document.getElementById("fade");

  /* ============================================================
     THE PROMPT IS ON THE THING — CBZ.prisonPrompt

     OWNER (2026-09-05): "it should be like on the cell door it should say
     to press e to close, instead of a button in middle of screen saying
     press e to close cell. you always put the noun on the button but really
     the noun should be what the button is on and it shouldnt say what its
     on. sabotage power should just be sabotage."

     So a prompt is a VERB pinned to a WORLD POINT. The word never names the
     object — the object is under it. Desktop and touch render the SAME
     element: a key chip + the verb on a keyboard, a tappable pill on a
     touchscreen (the chip is hidden there by mobile.css's .ikey rule and the
     pill fires touch.js's own data-tfn / data-tkey routing).

       CBZ.prisonPrompt(id, act, verb, opts)
         id     slot key — the owner re-arms it every frame, TTL retires it
         act    "@cbzFnName" (a POLLED verb must name a function: touch.js's
                synthesized keydown/keyup is gone before the poll runs) or a
                key letter for an event-driven listener
         verb   the word. ONE verb, no noun: "Close", "Sabotage", "Crawl".
         opts   at    {x,y,z} the thing this is about. The label floats over
                      it. Absent = no thing (the nuke) → the bottom band.
                key   letter the desktop chip shows for an @fn act (dflt "E")
                hold  a hold-to-work beat (pick / saw) — the chip says HOLD
                prog  0..1 through a timed beat whose time IS the play (saw,
                      cut). A thin line under the verb, on the thing itself.
                      Never a percentage: nobody reads a number off a saw.
                sub   a small second line ("to Cell Block Aisle")
                d2    squared metres to the thing, for ONE PILL below
                bind  the desktop key (opts.key, dflt E) fires the @fn act
                      while the pill is shown; no polling in the owner
                group a panel id: pills sharing the shown pill's group
                      show together (a lift car's floor buttons)
                row   0.. the pill's line within its group, stacked down

     A prompt lives exactly as long as its owner keeps arming it: the sweep
     below retires any slot not re-armed within the last two frames. There is
     no time-based tail — MEASURED (tools/visual-presets/prison-prompt-live
     .mjs): a 0.25 s TTL let the door label outlive the door by fifteen
     frames of a mouse turn, sliding across the screen pinned to nothing.

     ONE PILL, THE NEAREST (owner's law 5: "fewer button popups"). Several
     owners may arm at once — a vent beside a crate beside the breaker — and
     exactly one is shown: the thing you are stood closest to. Losers are
     hidden, not removed, so their owners' re-arm loops are untouched.
  ============================================================ */
  let promptLayer = null;
  const pills = new Map();          // id -> {wrap, sig, frame, d2, seq, at, shown}
  const DEFAULT_D2 = 4;
  let pillSeq = 0;
  const _pv = new THREE.Vector3();

  function onTouch() {
    if (CBZ.touchMode) return true;
    try { return !!(document.body && document.body.classList.contains("touch")); } catch (e) { return false; }
  }

  function ensureLayer() {
    if (promptLayer) return promptLayer;
    promptLayer = document.createElement("div");
    promptLayer.id = "prisonPrompts";
    document.body.appendChild(promptLayer);
    return promptLayer;
  }

  // CUFFED (CBZ.arrest.playerCuffed): every verb pinned on a thing is a hand
  // verb (a door handle, a lift button, a grille, a car door), so none of
  // them is offered and none fires. The pills simply are not there.
  function cuffedNow() { return !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on() && !CBZ.cuffedPlayer.chains); }   // (chained in front his hands still reach)
  function fireAct(act) {
    if (cuffedNow()) return;
    if (String(act).charAt(0) === "@") {
      const fn = String(act).slice(1);
      if (typeof CBZ[fn] === "function") CBZ[fn]();
    } else if (CBZ.touchKeyTap) CBZ.touchKeyTap(String(act));
  }

  // One prompt = an anchor div (positioned) holding the pill. The pill is a
  // <button class="tpill"> to touch.js's contract, so the capture-phase click
  // router there fires it and the UI_SEL list keeps a tap on it from becoming
  // a joystick press or a world tap. The local listener is the degrade path.
  function makePill(act, verb, opts) {
    const wrap = document.createElement("div");
    wrap.className = "wprompt" + (opts.at ? "" : " band") + (opts.group ? " wgroup" : "") + (opts.lead ? " lead" : "") +
      (opts.side ? " wside" : "") + (opts.stack === "up" && !opts.lead ? " nocaret" : "");
    // A LABEL ROW (a person's name over his verbs): words, not a button
    if (opts.label) {
      const nm = document.createElement("div");
      nm.className = "wname";
      const parts = String(verb).split("  ");
      const strong = document.createElement("span");
      strong.className = "wverb";
      strong.textContent = parts[0];
      nm.appendChild(strong);
      if (parts[1]) { const r = document.createElement("span"); r.className = "wrole"; r.textContent = parts[1]; nm.appendChild(r); }
      wrap.appendChild(nm);
      return wrap;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tpill";
    if (String(act).charAt(0) === "@") b.setAttribute("data-tfn", String(act).slice(1));
    else b.setAttribute("data-tkey", String(act));
    const key = document.createElement("span");
    key.className = "ikey wkey";
    const raw = opts.key || (String(act).charAt(0) === "@" ? "e" : String(act));
    // the pad's button while the pad is in hand (systems/gamepad.js)
    const pg = CBZ.padActive && CBZ.padActive() && CBZ.padGlyph ? CBZ.padGlyph(raw) : null;
    const letter = pg || String(raw).toUpperCase();
    key.textContent = opts.hold ? "HOLD " + letter : letter;
    const word = document.createElement("span");
    word.className = "wverb";
    word.textContent = verb;
    b.appendChild(key); b.appendChild(word);
    if (opts.sub) {
      const sub = document.createElement("span");
      sub.className = "wsub";
      sub.textContent = opts.sub;
      b.appendChild(sub);
    }
    b.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      fireAct(act);
    });
    wrap.appendChild(b);
    return wrap;
  }

  /* ---- CBZ.prisonReach(at, o): CAN YOUR HANDS GET THERE? --------------------
     OWNER (2026-09-29): "the button works too far, like from the second floor
     I can close the cell below it looking down; the button shows through
     shit." Every prompt-on-the-thing only armed on a flat XZ radius, so the
     tier above a cell, the far side of a wall and a closed door between you
     and a lock all counted as "at it". A verb on a thing now needs:
       SAME FLOOR   o.fy (the floor the thing stands on) within 1.2 m of your
                    feet, or, with no fy, the point itself between 1.0 m below
                    your feet and 2.6 m above them (a grille, a lock, a box);
       CLEAR SIGHT  nothing solid on the line from your eyes to it: a wall, a
                    closed door, a floor slab (CBZ.platforms). `o.skip` lists
                    the thing's own colliders, and the last `o.pad` metres
                    (default 0.25) are the thing itself, not in the way.
     Reach and facing stay each owner's own (they differ: a lock is an arm's
     length, a console a step). prisonPrompt applies this to every escape-mode
     pill that has an `at`, so a site that polls its own key must act only
     when prisonPrompt returned true. */
  const _rh = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  function eyeY() {
    const P = CBZ.player;
    return ((P && P.pos && P.pos.y) || 0) + (P && P.crouch ? 1.0 : 1.55);
  }
  function segBlocked(ax, ay, az, bx, by, bz, skip) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const skipFn = skip && skip.length ? function (c) { return skip.indexOf(c) < 0; } : null;
    if (CBZ.rayColliders) {
      try {
        if (CBZ.rayColliders(ax, ay, az, dx, dy, dz, 1, _rh, { any: true, filter: skipFn })) return true;
      } catch (e) { /* no grid on this page: the plain scan below */ }
    } else {
      // no broadphase (a headless check): the same slab test over every box
      const cols = CBZ.colliders || [];
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c || (skipFn && !skipFn(c))) continue;
        let t0 = 0, t1 = 1, ok = true;
        const lo = [c.minX, c.y0 != null ? c.y0 : -1e9, c.minZ], hi = [c.maxX, c.y1 != null ? c.y1 : 1e9, c.maxZ];
        const o = [ax, ay, az], d = [dx, dy, dz];
        for (let k = 0; k < 3 && ok; k++) {
          if (Math.abs(d[k]) < 1e-12) { if (o[k] < lo[k] || o[k] > hi[k]) ok = false; continue; }
          let ta = (lo[k] - o[k]) / d[k], tb = (hi[k] - o[k]) / d[k];
          if (ta > tb) { const q = ta; ta = tb; tb = q; }
          if (ta > t0) t0 = ta;
          if (tb < t1) t1 = tb;
          if (t0 > t1) ok = false;
        }
        if (ok) return true;
      }
    }
    // a floor slab between the eyes and the thing (the tier over a cell)
    const pl = CBZ.platforms || [];
    if (Math.abs(dy) > 1e-6) {
      for (let i = 0; i < pl.length; i++) {
        const p = pl[i];
        if (!p || p.top == null) continue;
        const t = (p.top - 0.02 - ay) / dy;               // the slab's underside-ish plane
        if (t <= 0.02 || t >= 0.98) continue;
        const x = ax + dx * t, z = az + dz * t;
        if (x > p.minX && x < p.maxX && z > p.minZ && z < p.maxZ) return true;
      }
    }
    return false;
  }
  const _reachTmp = [], _reachSkip = [];
  function prisonReach(at, o) {
    const P = CBZ.player;
    if (!at || !P || !P.pos) return false;
    o = o || {};
    const feet = P.pos.y || 0;
    if (o.fy != null) { if (Math.abs(o.fy - feet) > 1.2) return false; }
    else { const h = (at.y || 0) - feet; if (h < -1.0 || h > 2.6) return false; }
    const ex = P.pos.x, ey = eyeY(), ez = P.pos.z;
    let bx = at.x, by = at.y, bz = at.z;
    const L = Math.hypot(bx - ex, by - ey, bz - ez);
    const pad = o.pad != null ? o.pad : 0.25;
    if (L <= pad) return true;
    // the thing's own body is not in the way of the thing: a box that holds
    // the point (the safe the dial is on, the leaf the lock is in) is skipped
    _reachSkip.length = 0;
    if (o.skip) for (let i = 0; i < o.skip.length; i++) _reachSkip.push(o.skip[i]);
    const cols = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(at.x, at.z, 1.5, _reachTmp) : (CBZ.colliders || []);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || at.x <= c.minX || at.x >= c.maxX || at.z <= c.minZ || at.z >= c.maxZ) continue;
      if (c.y0 != null && (at.y < c.y0 || at.y > c.y1)) continue;
      _reachSkip.push(c);
    }
    const k = (L - pad) / L;
    bx = ex + (bx - ex) * k; by = ey + (by - ey) * k; bz = ez + (bz - ez) * k;
    const ok = !segBlocked(ex, ey, ez, bx, by, bz, _reachSkip);
    _reachTmp.length = 0;
    _reachSkip.length = 0;
    return ok;
  }
  CBZ.prisonReach = prisonReach;

  function prisonPrompt(id, act, verb, opts) {
    if (!act || !verb) return false;
    if (cuffedNow()) return false;
    opts = opts || {};
    // the reach law above, for every prison pill pinned on a thing
    if (opts.at && !opts.city && !opts.noReach && CBZ.game && CBZ.game.mode === "escape" &&
        !prisonReach(opts.at, { fy: opts.fy, skip: opts.skip, pad: opts.pad })) {
      prisonPromptClear(id);
      return false;
    }
    const sig = act + "|" + verb + "|" + (opts.sub || "") + "|" + (opts.hold ? 1 : 0) + "|" + (opts.at ? 1 : 0) + "|" + (opts.key || "") +
      "|" + (opts.lead ? 1 : 0) + "|" + (opts.group ? 1 : 0) + "|" + (opts.stack || "") +
      "|" + (opts.side ? 1 : 0) + "|" + (opts.label ? 1 : 0) + "|" + (CBZ.padActive && CBZ.padActive() ? "pad" : "");
    let p = pills.get(id);
    if (!p || p.sig !== sig) {
      if (p && p.wrap.parentNode) p.wrap.parentNode.removeChild(p.wrap);
      p = { wrap: makePill(act, verb, opts), sig: sig, frame: 0, d2: 0, seq: 0, at: null, shown: null };
      pills.set(id, p);
      ensureLayer().appendChild(p.wrap);
    }
    p.at = opts.at || null;
    setProg(p, opts.prog);
    p.city = !!opts.city;          // a CITY verb on a thing (boarding.js car doors) survives the city gate below
    // PANEL GROUPS + BOUND KEYS (city/elevators.js, the island tower lifts).
    // `group`: a panel with several buttons (a lift car's floor buttons) is ONE
    // thing, so every pill sharing the nearest pill's group shows with it,
    // stacked `row` lines down. `bind`: the pill's own key fires its @fn act on
    // a keyboard while the pill is SHOWN (capture phase, below), so an owner
    // does not have to poll a key and every other [E] listener stands aside.
    p.group = opts.group || null;
    p.row = opts.row | 0;
    // a cluster on a PERSON stacks UP from over his head (row 0, the lead
    // verb, nearest the head); a lift panel stacks down from its first button
    p.up = opts.stack === "up";
    // a line you SAY (what you know, in the snitch menu) is content, not a
    // button naming its object: the noun audit below does not count it
    p.quote = !!opts.quote;
    p.side = !!opts.side;
    p.label = !!opts.label;
    // `floor`: a thing lying at your feet (a dropped card, a gun by a body).
    // Looking level in first person it sits just under the bottom of the
    // frame; its pill then waits at the bottom edge over it (placePrompt)
    // instead of vanishing, which on a phone was the only way to take it.
    p.floor = !!opts.floor;
    // `box`: () => world AABBs of the thing (a man's body, a door's leaf +
    // frame); the pill is laid out BESIDE their screen rect, never on it.
    // `dock`: on touch this group sits in the dock by the thumb instead.
    p.box = typeof opts.box === "function" ? opts.box : null;
    p.dock = !!opts.dock;
    p.always = !!opts.always;
    // `glass`: { left, bottom } in CSS px: a fixed place on the screen, the rows stacked up from it. At the wheel of a
    // car on a phone (city/roadsense.js: the driver at your window) the answers stand by the left thumb, over HORN
    p.glass = opts.glass || null;
    p.id = id;
    p.act = act;
    p.word = String(verb) + (opts.sub ? " " + opts.sub : "");
    p.bind = opts.bind ? String(opts.key || "e").toLowerCase() : "";
    p.frame = frameNo;
    // Unranked callers sit at 2 m — the range nearly every prison prompt arms
    // itself at — so a site that never learns about d2 still competes fairly.
    p.d2 = (opts.d2 == null || !isFinite(opts.d2)) ? DEFAULT_D2 : opts.d2;
    p.seq = ++pillSeq;
    promptLayer.classList.add("on");
    return true;
  }

  // the work line: a hairline under the pill, anchored with it over the
  // thing. Updated in place (not part of the pill's signature), so a saw
  // stroke never rebuilds the button under the player's finger.
  function setProg(p, v) {
    const on = v != null && isFinite(v) && v > 0;
    if (!on) { if (p.bar) p.bar.style.display = "none"; return; }
    if (!p.bar) {
      const bar = document.createElement("div");
      bar.style.cssText = "position:absolute;left:10%;right:10%;bottom:11px;height:3px;border-radius:2px;z-index:1;" +
        "background:rgba(10,16,24,.55);overflow:hidden;pointer-events:none";
      const fill = document.createElement("div");
      fill.style.cssText = "height:100%;width:0;background:#ffd27a;border-radius:2px";
      bar.appendChild(fill);
      p.wrap.appendChild(bar);
      p.bar = bar; p.barFill = fill;
    }
    p.bar.style.display = "";
    const w = (Math.min(1, v) * 100).toFixed(1) + "%";
    if (p.barFill.style.width !== w) p.barFill.style.width = w;
  }

  function prisonPromptClear(id) {
    const p = pills.get(id);
    if (!p) return;
    if (p.wrap.parentNode) p.wrap.parentNode.removeChild(p.wrap);
    pills.delete(id);
    if (promptLayer && !pills.size) promptLayer.classList.remove("on");
  }

  // ONE PILL: the thing you are LOOKING at, then the nearest. A pin dead ahead
  // counts at 0.6x its distance, one beside you at 1.6x, so a ladder you face
  // beats a lift button at your shoulder (owner: priority is what you look at).
  function lookWeight(p) {
    const P = CBZ.player, cam = CBZ.cam;
    if (!p.at || !P || !P.pos || !cam || !CBZ.game || (CBZ.game.mode !== "city" && CBZ.game.mode !== "escape")) return 1;
    const dx = p.at.x - P.pos.x, dz = p.at.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.4) return 0.6;
    const face = Math.max(0, (dx / d) * -Math.sin(cam.yaw) + (dz / d) * -Math.cos(cam.yaw));
    return 1.6 - face;
  }
  /* ON TOUCH THE DOCK IS ITS OWN PLACE. A person's verbs on a phone are not
     on him at all: they sit in the dock by the thumb (layoutDock below), and
     they used to enter this contest at d2 = 0, so the man you had tapped beat
     every pill on every thing for as long as he stayed selected: tap the man
     beside the dropped keycard and its Take was gone until you walked off.
     They cannot cover a pill pinned on a thing (the dock is laid out clear of
     the thumb cluster, the pin rides the thing), so on touch the dock group
     and the best pill on a thing are chosen separately and both show. On a
     keyboard they share the keys, so there it is still one contest. */
  function pick(filter) {
    let best = null, bestW = Infinity, bestBoundCity = false;
    // (that rule is about keys. A finger has none: the van's ramp four metres behind him hid Drive at its door, and
    //  there was no other way in. On touch what he stands at and looks at wins, as for every other pin.)
    const keys = !onTouch();
    pills.forEach(function (p) {
      if (filter && !filter(p)) return;
      const bc = !!(keys && p.city && p.bind);
      // In city mode a bound world pin (car trunk [E], lift call, van ramp)
      // must never be hidden by an unbound advisory pin (car-door [F], whose
      // key already routes through cityTryNearestRide without the pill).
      if (bestBoundCity && p.city && !p.bind) return;
      const w = p.d2 * lookWeight(p);
      if (!best || (bc && !bestBoundCity && best.city && !best.bind) || w < bestW - 1e-6 || (w <= bestW + 1e-6 && p.seq > best.seq)) {
        best = p; bestW = w; bestBoundCity = bc;
      }
    });
    return best;
  }
  /* `always`: a thing ON YOU, not in front of you (the radio on an officer's
     shoulder, systems/prisonshift.js). It is never the best pill and never
     hides one: it stands under whatever is shown, with a key of its own. */
  const isDock = function (p) { return p.dock && !p.always; };
  const notDock = function (p) { return !p.dock && !p.always; };
  const notOnYou = function (p) { return !p.always; };
  function arbitrate() {
    let best, dockBest = null;
    if (onTouch()) {
      dockBest = pick(isDock);
      best = pick(notDock) || dockBest;
    } else best = pick(notOnYou);
    let onYou = null;
    pills.forEach(function (p) {
      if (p.always) onYou = p;
      const show = p.always || p === best || p === dockBest || !!(best && best.group && p.group === best.group) ||
        !!(dockBest && dockBest.group && p.group === dockBest.group);
      if (p.shown !== show) { p.shown = show; p.wrap.style.display = show ? "" : "none"; }
    });
    return best || onYou;
  }

  // A BOUND pill's key, on a keyboard. Capture phase on window, so it runs
  // before the city's [E] ride router and survival's [E] grab: the verb pinned
  // over the thing you are standing at is what the key does, and nothing
  // else also fires on the same press.
  addEventListener("keydown", function (e) {
    if (!pills.size || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const gm = CBZ.game;
    if (!gm || gm.state !== "playing") return;
    const k = String(e.key || "").toLowerCase();
    let hit = null;
    pills.forEach(function (p) { if (!hit && p.shown && p.bind && p.bind === k && frameNo - p.frame <= 2) hit = p; });
    if (!hit) return;
    // CITY / ISLANDS: the card's target and this pin may both offer the key.
    // When the card owns tap-[k], leave the press for the card's own listener.
    // When this pin owns tap-[k] (e.g. car trunk [E] Open) AND the card also
    // has a HOLD [k] verb (e.g. a person's [HOLD E] Grab), defer to
    // city/interactions.js's tap-vs-hold timer so tap opens the trunk and
    // hold grabs the person.
    const inCityCard = gm.mode === "city" || !!(CBZ.economyMode && CBZ.economyMode(gm.mode));
    if (inCityCard && CBZ.cityUseOwner) {
      const owner = CBZ.cityUseOwner(k);
      if (owner === "card") return;
      if (k === "e" && CBZ.cityInteractHasHold && CBZ.cityInteractHasHold("e")) return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    fireAct(hit.act);
  }, true);

  // The shown BOUND pin for a key, if any: { at, d2, id } (city/interactions.js
  // weighs it against the card's target to decide who owns the press).
  CBZ.prisonPromptVisible = function (id) {
    const p = pills.get(id);
    return !!(p && p.shown && frameNo - p.frame <= 2);
  };
  CBZ.prisonPromptShownFor = function (key) {
    key = String(key || "e").toLowerCase();
    let hit = null;
    pills.forEach(function (p) { if (!hit && p.shown && p.bind === key && frameNo - p.frame <= 2) hit = p; });
    return hit ? { at: hit.at, d2: hit.d2, id: hit.id } : null;
  };
  // Fire the live shown BOUND pin for a key (used by city/interactions.js when
  // tap-[E] opens a trunk/lift while HOLD-[E] grabs a person standing beside it).
  CBZ.prisonPromptFire = function (key) {
    key = String(key || "e").toLowerCase();
    let hit = null;
    pills.forEach(function (p) { if (!hit && p.shown && p.bind === key && frameNo - p.frame <= 2) hit = p; });
    if (!hit) return false;
    fireAct(hit.act);
    return true;
  };

  /* Pin the shown prompt over its thing: project the world point through the
     LIVE camera (camera.js updates it at always-order 50; this runs at 96).
     OFF THE FRAME = NO LABEL. A point behind the camera, or past the edge by
     more than a sliver, hides the label; only a point just off the edge is
     held at the margin. The first version clamped EVERY off-screen anchor to
     the edge, and that is what the owner saw as "nowhere close to the cell
     door" — a word parked on the border, pinned to nothing (18% of frames in
     a live walk-and-turn, worst 2,500 px from the leaf). The verb still
     works off-screen; it just does not pretend to be somewhere. */
  const EDGE = 0.03, SLIVER = 1.12;
  const groupRows = { min: 0, max: 0 };   // the shown side column's row span (the sweep fills it)
  function placePrompt(p) {
    if (p.glass) {
      if (p._lay) { p._lay = ""; p.wrap.classList.remove("wabs", "wdock"); p.wrap.style.width = ""; }
      moveTo(p, Math.round(p.glass.left + (p.wrap.offsetWidth || 150) / 2), Math.round(p.glass.bottom - (p.row || 0) * (onTouch() ? 62 : 36))); return;
    }
    if (!p.at) return;
    const cam = CBZ.camera;
    if (!cam) return;
    if (p._lay) { p._lay = ""; p.wrap.classList.remove("wabs", "wdock"); p.wrap.style.width = ""; }
    // THIS frame's camera, not last frame's. camera.js moved it at order 50;
    // the renderer will not refresh matrixWorldInverse until the draw AFTER
    // this, so project() here would trail the camera by a frame — which on
    // a fast mouse turn reads as the label swimming off the door. r128's
    // Camera.updateMatrixWorld refreshes the inverse too.
    cam.updateMatrixWorld();
    _pv.set(p.at.x, p.at.y, p.at.z).project(cam);
    // a floor thing just under the frame (in front of you, inside the frame's
    // width) holds at the bottom edge straight above where it lies
    const underFoot = p.floor && _pv.z <= 1 && _pv.y < -SLIVER && Math.abs(_pv.x) <= SLIVER && inFront(cam, p.at);
    if (!underFoot && (_pv.z > 1 || Math.abs(_pv.x) > SLIVER || Math.abs(_pv.y) > SLIVER)) { p.wrap.style.visibility = "hidden"; return; }
    const w = window.innerWidth || 800, h = window.innerHeight || 600;
    const nx = Math.max(-1 + EDGE * 2, Math.min(1 - EDGE * 2, _pv.x));
    const ny = Math.max(-1 + EDGE * 4, Math.min(1 - EDGE * 2, _pv.y));
    const rowH = onTouch() ? 66 : 36;
    let sy0 = Math.round((-ny * 0.5 + 0.5) * h);
    if (p.side && p.group) {
      const top = sy0 + groupRows.min * rowH - rowH / 2, bot = sy0 + groupRows.max * rowH + rowH / 2;
      if (bot > h - 8) sy0 -= Math.min(bot - (h - 8), Math.max(0, top - 8));
      else if (top < 8) sy0 += 8 - top;
    }
    const sx = Math.round((nx * 0.5 + 0.5) * w), sy = sy0 + (p.row || 0) * rowH * (p.up ? -1 : 1);
    if (p.side) {
      const flip = sx > w - 190;
      if (p._flip !== flip) { p._flip = flip; p.wrap.classList.toggle("flip", flip); }
    }
    moveTo(p, sx, sy);
    if (!p.group) clearHud(p, sx, sy);
  }
  // the point is ahead of the lens (not behind your head): project() of a
  // point behind the camera can land anywhere, z alone is not enough below
  // the near plane's corners
  const _cf = new THREE.Vector3();
  function inFront(cam, at) {
    cam.getWorldDirection(_cf);
    const e = cam.matrixWorld.elements;
    return (at.x - e[12]) * _cf.x + (at.y - e[13]) * _cf.y + (at.z - e[14]) * _cf.z > 0.05;
  }
  /* NEVER UNDER A CONTROL OR OVER THE PLAYER. A lone pill pinned low on the
     glass could land under the weapon bar, the fire cluster, the hotbar, or
     on top of the third-person player character. Shift it clear. */
  // where the pill stands: its size and how it hangs on its point are measured four times a second, its place is known
  function pillRect(p) {
    const now = performance.now(); let c = p._cr;
    if (!c || c.flip !== p._flip || now - c.at > 250 || now < c.at) {
      const r = p.wrap.getBoundingClientRect();
      c = p._cr = { at: now, flip: p._flip, x: r.left - p._sx, y: r.top - p._sy, w: r.width, h: r.height };
    }
    const l = p._sx + c.x, t = p._sy + c.y;
    return { left: l, top: t, right: l + c.w, bottom: t + c.h, width: c.w, height: c.h };
  }
  function clearHud(p, sx, sy) {
    const obs = hudObstacles(onTouch());
    const pr = playerScreenRect(8);
    if (pr) obs.push(pr);
    if (!obs.length) return;
    const W = window.innerWidth || 800, H = window.innerHeight || 600;
    for (let k = 0; k < 4; k++) {
      const r = pillRect(p);
      if (r.width < 2) return;
      let hitP = false, lift = 0;
      if (pr && r.left < pr.r + 4 && r.right > pr.l - 4 && r.top < pr.b + 4 && r.bottom > pr.t - 4) {
        hitP = true;
        // prefer stepping horizontally past the player's nearer clear side
        const rw = r.width;
        const rightX = Math.ceil(pr.r + 12 + rw / 2);
        const leftX = Math.floor(pr.l - 12 - rw / 2);
        const canR = rightX + rw / 2 <= W - 8, canL = leftX - rw / 2 >= 8;
        if (canR && (!canL || Math.abs(rightX - sx) <= Math.abs(leftX - sx))) sx = rightX;
        else if (canL) sx = leftX;
        else lift = Math.max(lift, r.bottom - pr.t + 8);
      }
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        if (o === pr) continue;
        if (r.left < o.r + 4 && r.right > o.l - 4 && r.top < o.b + 4 && r.bottom > o.t - 4) lift = Math.max(lift, r.bottom - o.t + 6);
      }
      if (!hitP && lift <= 0) return;
      if (lift > 0 && sy - lift >= 8) sy -= Math.ceil(lift);
      moveTo(p, Math.max(8, Math.min(W - 8, sx)), Math.max(8, Math.min(H - 8, sy)));
    }
  }
  function moveTo(p, x, y) {
    x = Math.round(x); y = Math.round(y);
    if (p._sx !== x || p._sy !== y) {
      p._sx = x; p._sy = y;
      p.wrap.style.left = x + "px";
      p.wrap.style.top = y + "px";
    }
    p.wrap.style.visibility = "";
  }

  /* ==========================================================================
     NEVER ON THE THING, ALWAYS BESIDE IT (owner, 2026-09-30, on the verbs
     pinned to a man: "I like it on computer if you put it in a good spot to
     the side of them. Not, it can't be overlapping them. It can't block them
     at all.")

     A prompt that carries `box` (a function returning world AABBs: a man's
     body, a door's leaf and its frame) is laid out against the SCREEN
     rectangle those boxes project to, every frame, through the live camera:
     the whole column just outside it, his right by default, his left when the
     right runs off the glass or into a HUD readout. The side is sticky (it
     only comes back once the right fits with room to spare) and the column
     eases toward its spot, but the ease is clamped: whatever the smoothing
     says, the column's near edge never crosses into the box.

     And on TOUCH a `dock` group (a person's verbs) is not on him at all:
     "put those buttons back where they were so that they don't overlap with
     other buttons. And don't take up too much of the HUD." It sits in THE
     DOCK, left of the right-thumb cluster, at a spot derived from the live
     rects of every touch control on screen (joystick, the fire/jump/eye
     cluster, pause, Plan, the belt) so it never covers one of them.
     ========================================================================== */
  const SIDE_GAP = 14;                  // px between the body's edge and the column
  const DOCK_GAP = 10;                  // px kept clear of every touch control
  const _bx = new THREE.Vector3();
  // world AABBs -> the screen rect they cover, or null (behind / off the glass)
  function screenRect(boxes) {
    const cam = CBZ.camera;
    if (!cam || !boxes || !boxes.length) return null;
    cam.updateMatrixWorld();                     // this frame's camera (see placePrompt)
    const w = window.innerWidth || 800, h = window.innerHeight || 600;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, n = 0;
    for (let i = 0; i < boxes.length; i++) {
      const B = boxes[i];
      if (!B) continue;
      for (let k = 0; k < 8; k++) {
        _bx.set(k & 1 ? B.maxX : B.minX, k & 2 ? B.maxY : B.minY, k & 4 ? B.maxZ : B.minZ).project(cam);
        if (_bx.z > 1) continue;                 // behind the lens
        const x = (_bx.x * 0.5 + 0.5) * w, y = (-_bx.y * 0.5 + 0.5) * h;
        if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
        n++;
      }
    }
    if (!n || r < 0 || l > w || b < 0 || t > h) return null;
    return { l: l, t: t, r: r, b: b };
  }
  CBZ.prisonScreenRect = screenRect;

  /* THE PLAYER'S OWN SILHOUETTE ON SCREEN (third-person). Interaction cards,
     verb columns and world-pinned prompts MUST NEVER cover the player's body
     or aimed weapon (especially during over-the-shoulder robberies). Returns
     { l, t, r, b, x, y, w, h } in CSS px, or null in first-person / driving /
     when the player rig is hidden or off-screen. */
  const _plV = new THREE.Vector3(), _plC = new THREE.Vector3(), _plMid = new THREE.Vector3();
  function playerScreenRect(pad) {
    const cam = CBZ.camera, P = CBZ.player;
    if (!cam || !P || !P.pos || P.dead || P.driving || P._aircraft) return null;
    const w = window.innerWidth || 800, h = window.innerHeight || 600;
    const p = pad == null ? 8 : pad;
    if (CBZ.fps && CBZ.fps.active) {
      if (CBZ.cityHasGun && CBZ.cityHasGun()) {
        const l = Math.max(0, Math.round(w * 0.56 - p));
        const t = Math.max(0, Math.round(h * 0.68 - p));
        const r = Math.min(w, Math.round(w * 0.80 + p));
        return { l: l, t: t, r: r, b: h, x: l, y: t, w: r - l, h: h - t };
      }
      return null;
    }
    const rig = CBZ.playerChar && CBZ.playerChar.group;
    if (rig && rig.visible === false) return null;
    cam.updateMatrixWorld();
    const base = (rig && rig.position) ? rig.position : P.pos;
    const bx = base.x, by = base.y, bz = base.z;
    const H = P.crouch ? 1.38 : 1.94, R = 0.44;
    const nearZ = -((cam.near || 0.1) + 0.06);
    const inv = cam.matrixWorldInverse;
    _plMid.set(bx, by + H * 0.56, bz).applyMatrix4(inv);
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, n = 0;
    const addPt = function (wx, wy, wz) {
      _plV.set(wx, wy, wz).applyMatrix4(inv);
      // clip points behind/near the camera plane along the segment to torso center
      if (_plV.z > nearZ) {
        if (_plMid.z >= nearZ) return;
        const denom = _plV.z - _plMid.z;
        if (Math.abs(denom) < 1e-5) return;
        const k = (nearZ - _plMid.z) / denom;
        _plV.lerpVectors(_plMid, _plV, Math.max(0, Math.min(1, k)));
      }
      _plC.copy(_plV).applyMatrix4(cam.projectionMatrix);
      const sx = (_plC.x * 0.5 + 0.5) * w, sy = (-_plC.y * 0.5 + 0.5) * h;
      if (!isFinite(sx) || !isFinite(sy)) return;
      if (sx < l) l = sx; if (sx > r) r = sx; if (sy < t) t = sy; if (sy > b) b = sy;
      n++;
    };
    const ys = [by + 0.04, by + H * 0.55, by + H];
    for (let yi = 0; yi < ys.length; yi++) {
      const yy = ys[yi];
      addPt(bx - R, yy, bz - R); addPt(bx + R, yy, bz - R);
      addPt(bx - R, yy, bz + R); addPt(bx + R, yy, bz + R);
    }
    addPt(bx, by + H + 0.06, bz);
    if (CBZ.cityHasGun && CBZ.cityHasGun() && CBZ.playerMuzzleWorld) {
      try {
        const mz = CBZ.playerMuzzleWorld();
        if (mz && isFinite(mz.x)) {
          addPt(mz.x, mz.y, mz.z);
          addPt(mz.x, mz.y - 0.12, mz.z);
        }
      } catch (e) {}
    }
    if (!n) return null;
    l = Math.max(0, l - p); t = Math.max(0, t - p);
    r = Math.min(w, r + p); b = Math.min(h, b + p);
    if (r - l < 4 || b - t < 4) return null;
    return { l: l, t: t, r: r, b: b, x: l, y: t, w: r - l, h: b - t };
  }
  CBZ.playerScreenRect = playerScreenRect;
  function hits(a, b, pad) {
    pad = pad || 0;
    return a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
  }
  function shownRect(el) {
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return null;
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, id: el.id || el.className || el.tagName };
  }
  /* WHAT ELSE IS ON THE GLASS. Touch: every control a thumb uses. Keyboard:
     the readouts a column must not sit on. The element list is re-queried
     every half second (controls come and go: RELOAD while armed, the belt
     once you carry something); their rects four times a second. They were read at every
     asking, in every step a prompt stood on the glass: thirty rectangles and thirty
     styles, just after the prompt had been moved, so the browser laid the whole page
     out anew each time (0.25 ms of Rivergate's step on the Mac, r80). Controls do not
     walk about. */
  const TOUCH_SEL = "#touch button, #tstick, #hudPauseBtn, #planBtn, #hotbar, #weaponStrip, #ammo, #tExit, #tveh button, #survVerbs .svbtn";
  const DESK_SEL = "#hotbar, #weaponStrip, #ammo, #hint, #planBtn, #escapePlan, #hudPauseBtn";
  const obsCache = { t: 0, touch: null, els: [], at: -1e9, rects: [] };
  function hudObstacles(touch) {
    const now = performance.now();
    if (obsCache.touch !== touch || now - obsCache.t > 500) {
      obsCache.t = now; obsCache.touch = touch;
      obsCache.els = Array.prototype.slice.call(document.querySelectorAll(touch ? TOUCH_SEL : DESK_SEL));
    }
    if (obsCache.t === now || now - obsCache.at > 250 || now < obsCache.at) {
      obsCache.at = now; obsCache.rects.length = 0;
      for (let i = 0; i < obsCache.els.length; i++) {
        const r = shownRect(obsCache.els[i]);
        if (r) obsCache.rects.push(r);
      }
    }
    return obsCache.rects.slice();              // (whoever asks adds the player's own outline to it)
  }
  CBZ.prisonHudObstacles = hudObstacles;
  function clearOf(rect, obs, pad) {
    for (let i = 0; i < obs.length; i++) if (hits(rect, obs[i], pad)) return false;
    return true;
  }

  /* THE DOCK: a free spot for a w x h block, left of the right-thumb cluster,
     as low as the controls allow (nearest the thumb). Scans up from the floor,
     then inward from the cluster; the first spot clear of every control by
     DOCK_GAP wins. -> { x, y, w, h, clear } */
  function dockSpot(bw, bh, obs) {
    const W = window.innerWidth || 800, H = window.innerHeight || 600, one = CBZ.wordPlace && CBZ.game && CBZ.game.mode === "escape" ? CBZ.wordPlace() : null;
    if (one) return { x: Math.max(8, one.x - bw), y: Math.max(8, one.y - bh), w: bw, h: bh, clear: true };
    obs = obs || hudObstacles(true);
    // the right-thumb cluster: controls in the right half, lower 2/3
    let cl = Infinity;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i], cx = (o.l + o.r) / 2, cy = (o.t + o.b) / 2;
      if (cx > W * 0.55 && cy > H * 0.3 && o.l < cl) cl = o.l;
    }
    const xr0 = (isFinite(cl) ? cl : W - 100) - DOCK_GAP - 2;
    const floor = H - 12, ceil = 8;
    for (let xr = xr0; xr - bw >= 8; xr -= 8) {
      for (let yb = floor; yb - bh >= ceil; yb -= 6) {
        const r = { l: xr - bw, t: yb - bh, r: xr, b: yb };
        if (clearOf(r, obs, DOCK_GAP)) return { x: r.l, y: r.t, w: bw, h: bh, clear: true };
      }
      if (xr0 - xr > W * 0.5) break;
    }
    return { x: Math.max(8, xr0 - bw), y: Math.max(ceil, floor - bh), w: bw, h: bh, clear: false };
  }
  CBZ.prisonDockSpot = dockSpot;
  // a size measured before Fredoka arrived is the fallback font's: once the
  // webfont lands every pill measures again, so a docked column's fixed width
  // is never narrower than its words
  try {
    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener("loadingdone", function () {
        pills.forEach(function (p) { p._nat = p._cr = null; if (!p.label) p.wrap.style.width = ""; });
      });
    }
  } catch (e) { /* no FontFaceSet: sizes stay as measured */ }

  // a pill's own size, measured once per build (the sig rebuilds it on change)
  function natSize(p, cls) {
    if (p._lay !== cls) {
      p.wrap.classList.remove("wabs", "wdock");
      p.wrap.classList.add(cls);
      p.wrap.style.width = "";
      p._lay = cls; p._nat = p._cr = null;
    }
    /* "Set do…" (owner, iPad 2026-10-19) WAS THIS LINE. offsetWidth rounds
       the column's widest word to a whole pixel, often DOWN (84.4 -> 84); the
       dock then fixed every pill at that width and the text overflowed by a
       fraction of a pixel, which is all text-overflow needs to cut the word.
       Measured now at max-content, sub-pixel, rounded UP. */
    if (!p._nat || !p._nat.w) {
      const prev = p.wrap.style.width;
      p.wrap.style.width = "max-content";
      const r = p.wrap.getBoundingClientRect();
      p.wrap.style.width = prev;
      p._nat = { w: Math.ceil(r.width) + 1, h: Math.ceil(r.height) };
    }
    return p._nat;
  }

  // a person's verbs on a touchscreen: name on top, the lead verb at the
  // bottom nearest the thumb, one width, tight gaps
  function layoutDock(list) {
    // the trade verbs' 6px on a phone; a tablet's 58px capsules keep 10
    const gap = (innerWidth >= 700 && innerHeight >= 550) ? 10 : 6;
    const name = list.filter(function (p) { return p.label; });
    const verbs = list.filter(function (p) { return !p.label; }).sort(function (a, b) { return b.row - a.row; });
    const ordered = name.concat(verbs);
    let bw = 0, bh = 0;
    // the buttons are as wide as the longest VERB; the name above never
    // widens them (it used to stretch every capsule to "Bishop  Black
    // Guerrilla Family") and is right-aligned, free to run further left
    for (let i = 0; i < ordered.length; i++) {
      const s = natSize(ordered[i], "wdock");
      if (!ordered[i].label) bw = Math.max(bw, s.w);
      bh += s.h + (i ? gap : 0);
    }
    if (!bw) for (let i = 0; i < ordered.length; i++) bw = Math.max(bw, ordered[i]._nat.w);
    bw = Math.ceil(bw);
    const spot = dockSpot(bw, bh);
    let y = spot.y;
    for (let i = 0; i < ordered.length; i++) {
      const p = ordered[i], s = p._nat;
      if (!p.label && p.wrap.style.width !== bw + "px") p.wrap.style.width = bw + "px";
      // the name is right-aligned over the column
      moveTo(p, p.label ? spot.x + bw - s.w : spot.x, y);
      y += s.h + gap;
    }
    dockState.rect = { l: spot.x, t: spot.y, r: spot.x + bw, b: spot.y + bh, clear: spot.clear };
  }
  const dockState = { rect: null };

  // keyed by the group (or the lone pill's id): which side it is on, where it eased to
  const beside = { key: null, side: 1, x: 0, y: 0 };
  function layoutBeside(list, boxes, key) {
    const W = window.innerWidth || 800, H = window.innerHeight || 600;
    const touch = onTouch();
    const R = screenRect(boxes);
    if (!R) { for (let i = 0; i < list.length; i++) list[i].wrap.style.visibility = "hidden"; besideState.rect = null; return; }
    const gap = touch ? 10 : 4;
    const ordered = list.slice().sort(function (a, b) { return (a.label ? -1 : 0) - (b.label ? -1 : 0) || a.row - b.row; });
    let bw = 0, bh = 0;
    for (let i = 0; i < ordered.length; i++) {
      const s = natSize(ordered[i], "wabs");
      bw = Math.max(bw, s.w); bh += s.h + (i ? gap : 0);
    }
    const obs = hudObstacles(touch);
    const pr = playerScreenRect(10);
    if (pr) obs.push(pr);
    // level with his upper body, kept on the glass
    const ty = Math.max(8, Math.min(H - 8 - bh, R.t + (R.b - R.t) * 0.1));
    const xOf = function (side) { return side > 0 ? R.r + SIDE_GAP : R.l - SIDE_GAP - bw; };
    const fits = function (side, margin) {
      const x = xOf(side);
      if (x < 8 + (margin || 0) || x + bw > W - 8 - (margin || 0)) return false;
      return clearOf({ l: x, t: ty, r: x + bw, b: ty + bh }, obs, 4);
    };
    const fresh = beside.key !== key;
    let side = fresh ? 1 : beside.side;
    if (fresh) { if (!fits(1) && fits(-1)) side = -1; }
    else if (side < 0) { if (fits(1, 24) || !fits(-1)) side = fits(1) ? 1 : side; }
    else if (!fits(1) && fits(-1)) side = -1;
    let tx = xOf(side);
    let y = ty;
    const roomR = W - 8 - (R.r + SIDE_GAP), roomL = R.l - SIDE_GAP - 8;
    let free = fits(side);
    if (!free && pr) {
      // target is partly behind/beside the player: step cleanly past the outer
      // edge of BOTH the target and the player at body height
      const outR = Math.max(R.r, pr.r) + SIDE_GAP;
      const outL = Math.min(R.l, pr.l) - SIDE_GAP - bw;
      if (outR + bw <= W - 8 && clearOf({ l: outR, t: ty, r: outR + bw, b: ty + bh }, obs, 4)) { tx = outR; side = 1; free = true; }
      else if (outL >= 8 && clearOf({ l: outL, t: ty, r: outL + bw, b: ty + bh }, obs, 4)) { tx = outL; side = -1; free = true; }
    }
    if (!free) {
      // neither side has room for the whole column beside him: above him,
      // then below, then the roomier side clamped onto the glass
      if (R.t - SIDE_GAP - bh >= 8 && (!pr || clearOf({ l: Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)), t: R.t - SIDE_GAP - bh, r: Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)) + bw, b: R.t - SIDE_GAP }, [pr], 4))) { y = R.t - SIDE_GAP - bh; tx = Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)); side = 0; }
      else if (R.b + SIDE_GAP + bh <= H - 8 && (!pr || clearOf({ l: Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)), t: R.b + SIDE_GAP, r: Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)) + bw, b: R.b + SIDE_GAP + bh }, [pr], 4))) { y = R.b + SIDE_GAP; tx = Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)); side = 0; }
      else if (pr && pr.t - SIDE_GAP - bh >= 8) { y = pr.t - SIDE_GAP - bh; tx = Math.max(8, Math.min(W - 8 - bw, (R.l + R.r) / 2 - bw / 2)); side = 0; }
      else { side = roomR >= roomL ? 1 : -1; tx = Math.max(8, Math.min(W - 8 - bw, xOf(side))); }
    }
    let x = tx;
    if (!fresh && beside.side === side) {
      // ease, then clamp the near edge back outside the body
      x = beside.x + (tx - beside.x) * 0.45;
      y = beside.y + (y - beside.y) * 0.35;
      if (side > 0) x = Math.max(x, R.r + SIDE_GAP);
      else if (side < 0) x = Math.min(x, R.l - SIDE_GAP - bw);
      x = Math.max(8, Math.min(W - 8 - bw, x));
      if (side === 0) y = (y < R.t) ? Math.min(y, R.t - SIDE_GAP - bh) : Math.max(y, R.b + SIDE_GAP);
      y = Math.max(8, Math.min(H - 8 - bh, y));
    }
    beside.key = key; beside.side = side; beside.x = x; beside.y = y;
    let yy = y;
    for (let i = 0; i < ordered.length; i++) {
      const p = ordered[i], s = p._nat;
      // the column hugs the body: right-aligned on his left
      moveTo(p, side < 0 ? x + bw - s.w : x, yy);
      yy += s.h + gap;
    }
    besideState.rect = { l: x, t: y, r: x + bw, b: y + bh, side: side };
    besideState.box = R;
  }
  const besideState = { rect: null, box: null };
  // what the layout did this frame (tools/prison-onthing-check reads it)
  CBZ.prisonPromptLayout = function () {
    return { dock: dockState.rect, beside: besideState.rect, box: besideState.box, side: beside.side };
  };

  // Sweep + placement. A prompt whose owner stopped re-arming it goes away
  // within two frames, and the whole layer stands down outside a live prison
  // run (a prison prompt must never survive into the city, a pause or a death
  // screen — a pause stops the updaters, so nothing re-arms and it clears).
  let frameNo = 0, handed = "";
  const _grp = [], _dockGrp = [];
  // to the city's column: rebuilt only when the words change
  let handedL = null;
  function handOver(L) {
    const D = CBZ.handVerbs && CBZ.handVerbs.dock; if (!D || !D.pins) return; if (!L || !L.length) { if (handedL) { handedL = null; handed = ""; D.pins(null); } return; }
    let k = ""; for (let i = 0; i < L.length; i++) if (!L[i].label) k += L[i].id + ":" + L[i].act + ":" + L[i].word + "|";
    if (k !== handed) { handed = k; handedL = L.filter(function (p) { return !p.label; }).map(function (p) { return { id: "pin-" + p.id, label: p.word.replace(/&/g, "&amp;").replace(/</g, "&lt;"), fn: function () { fireAct(p.act); } }; }); }
    D.pins(handedL);
  }
  // with a mouse: under the card at the crosshair, or where it would stand
  function layoutUnder(L) {
    const at = CBZ.wordPlace ? CBZ.wordPlace() : null; if (!at || !L.length) return; const c = CBZ.interactCardBox ? CBZ.interactCardBox() : null, H = window.innerHeight || 600; let y = c ? c.bottom + 6 : at.y;
    const O = L.slice().sort(function (a, b) { return (a.label ? -1 : 0) - (b.label ? -1 : 0) || (a.row || 0) - (b.row || 0); });
    for (let i = 0; i < O.length; i++) { const s = natSize(O[i], "wabs"); if (y + s.h > H - 8) { O[i].wrap.style.visibility = "hidden"; continue; } moveTo(O[i], at.x, y); y += s.h + 4; }
  }
  CBZ.onAlways(96, function () {
    frameNo++;
    if (!pills.size) { dockState.rect = null; besideState.rect = null; beside.key = null; handOver(null); return; }
    const gm = CBZ.game;
    const live = !!(gm && gm.state === "playing");
    const ids = [];
    pills.forEach(function (p, id) {
      if (!live || (gm.mode === "city" && !p.city) || frameNo - p.frame > 2) ids.push(id);
    });
    for (let i = 0; i < ids.length; i++) prisonPromptClear(ids[i]);
    dockState.rect = null; besideState.rect = null;
    if (!pills.size) { beside.key = null; handOver(null); return; }
    const best = arbitrate();
    if (!best) { handOver(null); return; }
    // the shown set: the best pill and (a panel) everything in its group;
    // on touch the dock's group goes to the dock and the rest is laid out on
    // its thing as usual
    _grp.length = 0; _dockGrp.length = 0;
    const touch = onTouch();
    pills.forEach(function (p) { if (p.shown) (touch && p.dock ? _dockGrp : _grp).push(p); });
    /* THE WORDS HAVE ONE PLACE (systems/touch_layout.js wordPlace). In Gang City, on the Frontier and in the prison what hangs
       on a thing no longer hangs in the picture: "Drive" rode on a car's door, "Call" on a wall, "Take out" over a boot, and
       with a man's verbs beside them the words were all over the glass. By a thumb in the city they are handed to the
       column that stands there anyway (systems/handverbs.js pins); in the prison they stand in a column of their own in the
       same place; with a mouse under the card at the crosshair. (The island of the disasters keeps its own way.) */
    if (gm.mode === "city" && touch) {
      _grp.push.apply(_grp, _dockGrp); _grp.sort(function (a, b) { return (a.row || 0) - (b.row || 0); });
      for (let i = 0; i < _grp.length; i++) _grp[i].wrap.style.visibility = "hidden";
      handOver(_grp); beside.key = null; return;
    }
    if (gm.mode === "city" || gm.mode === "escape") { if (touch) layoutDock(_dockGrp.concat(_grp)); else layoutUnder(_grp); beside.key = null; return; }
    if (_dockGrp.length) layoutDock(_dockGrp);
    if (!_grp.length) { beside.key = null; return; }
    const lead = _grp.indexOf(best) >= 0 ? best : _grp[0];
    const boxFn = lead.box || (_grp.filter(function (p) { return p.box; })[0] || {}).box;
    if (boxFn) {
      let boxes = null;
      try { boxes = boxFn(); } catch (e) { boxes = null; }
      if (boxes && boxes.length) { layoutBeside(_grp, boxes, boxFn); return; }
    }
    beside.key = null;
    groupRows.min = 0; groupRows.max = 0;
    _grp.forEach(function (p) { if (p.side) { groupRows.min = Math.min(groupRows.min, p.row || 0); groupRows.max = Math.max(groupRows.max, p.row || 0); } });
    _grp.forEach(function (p) { placePrompt(p); });
  });

  CBZ.prisonPrompt = prisonPrompt;
  CBZ.prisonPromptClear = prisonPromptClear;

  /* ---- CBZ.workLine(id, at, frac) — THE ONE WORK READOUT, ON THE THING ------
     OWNER: "when I pick up a key card, if there's a loading 0 to 100% bar,
     that's really stupid." Pickups are instant now. What is left timed is
     only work whose time IS the play (a drill on a vault door, a tap being
     wired, a lock being pried under a guard's nose), and its readout is a
     short hairline hung on the thing being worked, projected from its world
     point every frame. Never a number, never a HUD bar. Any game may use it
     (not gated to the prison like the pills above). The caller re-arms it
     every frame it is working; two frames without a re-arm and it is gone. */
  let workLayer = null;
  const workLines = new Map();       // id -> {el, fill, at, frac, frame}
  function workLine(id, at, frac) {
    if (!id || !at) return false;
    if (!workLayer) {
      workLayer = document.createElement("div");
      workLayer.id = "workLines";
      workLayer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:24";
      document.body.appendChild(workLayer);
    }
    let w = workLines.get(id);
    if (!w) {
      const el = document.createElement("div");
      el.style.cssText = "position:absolute;left:0;top:0;width:54px;height:4px;margin:-2px 0 0 -27px;" +
        "border-radius:2px;background:rgba(10,16,24,.6);box-shadow:0 0 0 1px rgba(255,255,255,.18);overflow:hidden;visibility:hidden;will-change:transform";      // (its own small sheet: without one the whole layer gets a screen-sized one)
      const fill = document.createElement("div");
      fill.style.cssText = "height:100%;width:0;background:#ffd27a";
      el.appendChild(fill);
      workLayer.appendChild(el);
      w = { el: el, fill: fill, at: null, frac: 0, frame: 0 };
      workLines.set(id, w);
    }
    w.at = at; w.frac = Math.max(0, Math.min(1, +frac || 0)); w.frame = frameNo;
    return true;
  }
  function workLineClear(id) {
    const w = workLines.get(id);
    if (!w) return;
    if (w.el.parentNode) w.el.parentNode.removeChild(w.el);
    workLines.delete(id);
  }
  CBZ.onAlways(96.5, function () {
    if (!workLines.size) return;
    const cam = CBZ.camera;
    const ids = [];
    workLines.forEach(function (w, id) { if (frameNo - w.frame > 2) ids.push(id); });
    for (let i = 0; i < ids.length; i++) workLineClear(ids[i]);
    if (!cam || !workLines.size) return;
    cam.updateMatrixWorld();
    const W = window.innerWidth || 800, H = window.innerHeight || 600;
    workLines.forEach(function (w) {
      _pv.set(w.at.x, w.at.y || 0, w.at.z).project(cam);
      if (_pv.z > 1 || Math.abs(_pv.x) > 1 || Math.abs(_pv.y) > 1) { w.el.style.visibility = "hidden"; return; }
      w.el.style.left = Math.round((_pv.x * 0.5 + 0.5) * W) + "px";
      w.el.style.top = Math.round((-_pv.y * 0.5 + 0.5) * H) + "px";
      w.fill.style.width = (w.frac * 100).toFixed(1) + "%";
      w.el.style.visibility = "";
    });
  });
  CBZ.workLine = workLine;
  CBZ.workLineClear = workLineClear;
  CBZ.prisonPromptShown = function () {
    let out = null;
    pills.forEach(function (p, id) {
      if (p.shown) out = { id: id, verb: p.wrap.querySelector(".wverb").textContent, sub: (p.wrap.querySelector(".wsub") || {}).textContent || "",
        key: (p.wrap.querySelector(".wkey") || {}).textContent || "", anchored: !!p.at, x: p._sx, y: p._sy };
    });
    return out;
  };

  /* ---- ratchet -------------------------------------------------------------
     Boot-stable by construction: every owning file DECLARES its site at load
     into a plain array (order-independent — killstreaks.js loads BEFORE this
     file), so the count never depends on the player having walked to a
     breaker. `legacy` is the number of prison prompts still naming a keyboard
     key on a touch screen and may only ever go DOWN. `nouned` is the number of
     LIVE prompts whose verb carries a noun ("Close cell", "Sabotage Power")
     and must stay 0. */
  const NOUN_RE = /\b(the|your|a|an|power|door|cell|lock|racks|crate|padlock|safe|vent|hatch)\b/i;
  CBZ.prisonPromptAudit = function () {
    const s = CBZ._prisonPromptSites || [];
    const pilled = [], textOnly = [];
    for (let i = 0; i < s.length; i++) (s[i].act ? pilled : textOnly).push(s[i].id);
    let shown = 0, nouned = 0, anchored = 0;
    pills.forEach(function (p) {
      if (p.shown) shown++;
      if (p.at) anchored++;
      if (!p.quote && NOUN_RE.test(p.wrap.querySelector(".wverb").textContent)) nouned++;
    });
    return {
      sites: s.length, pilled: pilled.length, textOnly: textOnly.length,
      legacy: 0, live: pills.size, shown: shown, anchored: anchored, nouned: nouned, touch: onTouch(),
      pilledIds: pilled, textOnlyIds: textOnly,
    };
  };

  /* ============================================================
     THE OTHER HALF OF THE VERB — CBZ.prisonDoors (close by tap, close by key)

     OWNER (verbatim): "all doors should open or close when pressed. I like
     auto open, don't remove, but I want ability to close. Of course still
     needing key. This is really mostly adding CLOSE BY TAP ON MOBILE, no
     button needed."

     THE MEASURED FAULT: every door in the compound was a one-way valve. Five
     files own a door primitive — world/door.js's unit sally port,
     world/prisonwings.js's nine pivot leaves, world/adminwing.js's two,
     world/gunroom.js's armoury gate plus its inner cage, world/cellblock.js's
     thirteen sliding cell fronts — and between them they exposed exactly ONE
     public close, CBZ.closeDoor, which only systems/lockdown.js and the run
     reset ever called. Twenty-seven doors, zero of them shuttable by hand.

     ONE SEAM, NOT FIVE COPIES. Each file DECLARES its doors into the plain
     array CBZ._prisonDoorSpecs at load — order-independent, the same trick
     CBZ._prisonPromptSites uses, and necessary because every world file above
     parses 130+ script tags before this one. This block is the only place
     that knows what the verb IS; the primitives themselves are untouched.

     A spec is:
       id / label   what the audit prints and what the desktop hint says
       at()         {x,y,z} of the leaf — the point reach is measured to
       pick()       meshes a tap ray may hit (the pivot / leaf / collider pane)
       col()        the leaf's own collider object, so the audit can state
                    whether a "closed" door is actually SOLID again — a shut
                    door with no collider in CBZ.colliders is a picture
       isOpen()     live state, read from the file's own flag
       permanent()  blown, or released by the control-room console. LAW 4: a
                    hole is a hole, and never becomes a door again.
       canUse()     THE CREDENTIAL, and it is the SAME test the file's open
                    path runs. It gates OPENING only: since 2026-09-30 any
                    open leaf can be pulled shut by hand (owner: "closing a
                    door or cell is easy").
       set(v)       the file's own setOpen/closeDoor. The SOUND belongs there,
                    so each door keeps voicing itself from its own coordinates
                    with the door_close cue systems/audio.js already ships.
       keys         (array, or fn -> array) the items that open it AT THE
                    DOOR ("Keycard", "Corridor Key", "Cell Key" ...); empty or
                    absent = unlocked. The pill on a shut door you cannot open
                    says "Locked" with keys[0] under it (owner, 2026-09-29:
                    "all doors can be opened with a key, not just a button").
       beat()       optional: true while the file's own hold-to-work verb on
                    this lock is live (a pick, a saw), so its pill is shown
                    instead of "Locked".
       cols()       optional: every slab the door has (the unit's sally port
                    has two faces); otherwise col(). Reach, floor and sight are
                    measured to these.
       floor()      optional: the floor the door stands on (else the slab's y0)
       autoR        metres of that file's own approach-open radius, so the
                    latch below knows how far away "away" is.

     THE LATCH (LAW 3). Auto-open stays exactly as it was — which means the
     instant you shut a door you are still standing in the radius that opened
     it. A deliberate close is a LATCH, not a suggestion: each owning tick
     asks CBZ.prisonDoorLatched(id) before its PROXIMITY open and skips it.
     The latch clears when you walk out of autoR + 2 m, when you deliberately
     open the door again, when anything else opens it (a guard tailgating, the
     racks thrown, a breaching charge), or when the run stops. Staff
     tailgating is deliberately NOT latched out: a guard with a card opens his
     own door, and that window is what the whole wing is built on.
     world/prisonwings.js's 3 s auto-shut composes with this instead of
     duplicating it — that timer only runs while a door is OPEN, and a latched
     door is shut, so the two never argue.
  ============================================================ */
  const doorSpecs = (CBZ._prisonDoorSpecs || (CBZ._prisonDoorSpecs = []));
  const LATCH_PAD = 2.0;              // metres past autoR that release the latch
  // ARM'S REACH, MEASURED TO THE LEAF (its shut slab), not to the middle of
  // the doorway: a 2.2 m pair is reachable from either jamb, a lock is not
  // reachable from across the room.
  const DOOR_REACH = 1.8;
  function dsafe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  function doorPoint(s) { return dsafe(function () { return s.at(); }, null); }
  function doorIsOpen(s) { return dsafe(function () { return !!s.isOpen(); }, false); }
  function doorGone(s) { return dsafe(function () { return !!(s.permanent && s.permanent()); }, true); }
  function gameT() { return (CBZ.game && CBZ.game.elapsed) || 0; }
  function doorCred(s) { return dsafe(function () { return !!s.canUse(); }, false); }
  function doorD2(s) {
    const p = doorPoint(s);
    if (!p || !player || !player.pos) return Infinity;
    const dx = player.pos.x - p.x, dz = player.pos.z - p.z;
    return dx * dx + dz * dz;
  }
  function doorById(id) {
    if (id && typeof id === "object") return id;
    for (let i = 0; i < doorSpecs.length; i++) if (doorSpecs[i].id === id) return doorSpecs[i];
    return null;
  }
  /* THE ONE PLACE A DOOR MOVES ON THE PLAYER'S OWN SAY-SO. A tap
     (systems/touch.js tapWorld) and the polled [E] below both end here, so
     the two can never drift — the same reason the pill verbs above are named
     functions rather than inlined key branches. */
  function doorAct(s, want) {
    if (!s) return null;
    if (doorGone(s)) return "gone";                     // blown / released: LAW 4
    if (doorIsOpen(s) === want) return "already";
    // SHUTTING A DOOR IS ALWAYS EASY (owner, 2026-09-30: "player should be able
    // to close every single cell ... closing a door or cell is easy and E
    // should always do it"). The key is for OPENING; a hand pulls any open
    // leaf to, a cell that is not yours, a seg door, a sally gate.
    if (want && !doorCred(s)) { doorDeny(s); return "denied"; } // the open path's own keys
    const spot = doorTouchSpot(s);                      // the leaf's face as it stood when the hand went to it
    dsafe(function () { return s.set(want, "player"); }, false);
    if (doorIsOpen(s) !== want) return "refused";
    s._latch = !want;                                   // shutting it LATCHES it shut
    // ...and an officer stood beside it does not card it open again in your
    // face: the readers wait a few seconds after a door is shut on purpose
    // (systems/bodydoors.js openerNear). One who walks INTO it still opens it.
    s._shutBy = want ? 0 : gameT() + 4;
    handOnDoor(s, spot);
    // the block notices a door opened off the clock (systems/prisondoorwatch.js)
    if (CBZ.prisonDoorWatch && CBZ.prisonDoorWatch.acted) dsafe(function () { return CBZ.prisonDoorWatch.acted(s, want); }, null);
    return want ? "opened" : "closed";
  }
  /* A DOOR IS MOVED WITH A HAND. The leaf used to swing on the keypress with
     both arms at the sides, and then was "pushed" by a take's reach that
     stopped a hand short of it. Now the PALM goes flat on the leaf's own near
     face (CBZ.verbs.touchSurface: the leaf mesh's oriented box, the face the
     player stands in front of, at chest height, clamped inside its edges)
     through CBZ.verbs.touch — the plant solver every hand on the world uses;
     the body steps in and turns to it if it stood off, and a leaf further
     than a step away gets no hand at all. First person: the same palm down
     the lens. Guarded: no verbs, no hand, the door still moves. */
  function doorTouchSpot(s) {
    const V = CBZ.verbs;
    if (!V || !V.touchSurface || !player || !player.pos) return null;
    const meshes = dsafe(function () { return s.pick ? s.pick() : null; }, null);
    const leaf = meshes && meshes[0];
    if (!leaf || !leaf.isObject3D) return null;
    const y = (player.pos.y || 0) + 1.05;
    return dsafe(function () { return V.touchSurface(leaf, { x: player.pos.x, y: y, z: player.pos.z }, y, 0.12); }, null);
  }
  function handOnDoor(s, spot) {
    const V = CBZ.verbs;
    if (!V || !V.touch || !spot) return;
    dsafe(function () { return V.touch(player, { point: spot.point, normal: spot.normal, kind: "palm", key: "door:" + s.id }); }, null);
  }
  /* ---- WHICH DOOR IS "THIS" DOOR -------------------------------------------
     (owner, 2026-09-29: "the button works too far ... shows through shit".)
     A door is the one you are at when ALL of these hold, measured to its
     leaf (the shut slab: s.cols() / s.col()), not to a centre point:
       REACH   within DOOR_REACH metres of the slab, in plan;
       FLOOR   the door's floor (the slab's y0, or s.floor()) within 1.2 m
               of your feet: the tier over a cell is not at that cell;
       SIGHT   a clear line from your eyes to the leaf (CBZ.prisonReach:
               walls, other doors, floor slabs), the door's own slab excepted;
       FACING  it is in front of the camera.
     Every door that is not blown counts, LOCKED ONES TOO: a locked door
     says it is locked, on the leaf, and what opens it. */
  function doorBoxes(s) {
    const b = dsafe(function () { return s.cols ? s.cols() : [s.col()]; }, null);
    return (b || []).filter(Boolean);
  }
  function doorFloor(s, box) {
    if (s.floor) { const f = dsafe(function () { return s.floor(); }, null); if (f != null) return f; }
    if (box && box.y0 != null) return box.y0;
    const p = doorPoint(s);
    return p ? Math.max(0, (p.y || 1.4) - 1.4) : 0;
  }
  // the nearest point of a slab, pulled 0.25 m in from its ends (the jambs
  // and the wall either side are not the leaf)
  function slabPoint(c, x, z) {
    const w = c.maxX - c.minX, d = c.maxZ - c.minZ;
    const ix = Math.min(0.25, w / 2), iz = Math.min(0.25, d / 2);
    return {
      x: Math.max(c.minX + (w > d ? ix : 0), Math.min(c.maxX - (w > d ? ix : 0), x)),
      z: Math.max(c.minZ + (d >= w ? iz : 0), Math.min(c.maxZ - (d >= w ? iz : 0), z)),
    };
  }
  function slabDist(c, x, z) {
    const dx = Math.max(c.minX - x, 0, x - c.maxX), dz = Math.max(c.minZ - z, 0, z - c.maxZ);
    return Math.hypot(dx, dz);
  }
  // -> { s, d, at } when the player can put a hand on door s right now
  function doorReach(s, facing) {
    if (!player || !player.pos) return null;
    const P = player.pos;
    const boxes = doorBoxes(s);
    let best = null;
    for (let i = 0; i < boxes.length; i++) {
      const c = boxes[i];
      const d = slabDist(c, P.x, P.z);
      if (d > DOOR_REACH || (best && d >= best.d)) continue;
      const fy = doorFloor(s, c);
      if (Math.abs(fy - (P.y || 0)) > 1.2) continue;
      const q = slabPoint(c, P.x, P.z);
      const at = { x: q.x, y: fy + 1.35, z: q.z };
      if (facing) {
        const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        const dx = at.x - P.x, dz = at.z - P.z, len = Math.hypot(dx, dz);
        // standing IN the doorway the leaf is at your shoulder: that is at it
        if (len > 0.35 && (dx / len) * fx + (dz / len) * fz < 0.3) continue;
      }
      if (!prisonReach(at, { fy: fy, skip: boxes, pad: 0.12 })) continue;
      best = { s: s, d: d, at: at, fy: fy };
    }
    return best;
  }
  function doorTarget(facing) {
    let best = null;
    for (let i = 0; i < doorSpecs.length; i++) {
      const s = doorSpecs[i];
      if (doorGone(s)) continue;
      const r = doorReach(s, facing);
      if (r && (!best || r.d < best.d)) best = r;
    }
    return best;
  }
  function doorKeys(s) {
    const k = s.keys;
    const v = typeof k === "function" ? dsafe(function () { return k(); }, null) : k;
    return v && v.length ? v : null;
  }
  // a hold-to-work beat of the door's own file is live (a pick, a saw): its
  // pill ("Pick", "Saw") is the verb, this one stands aside
  function doorBeat(s) { return !!(s.beat && dsafe(function () { return s.beat(); }, false)); }
  // what the pill on the leaf says, or null for no pill
  function doorVerb(s) {
    const open = doorIsOpen(s), cred = doorCred(s);
    if (open) return { verb: "Close" };                     // closing asks nothing (doorAct)
    if (cred) {
      const keys = doorKeys(s);
      const staff = !!(CBZ.prisonStaffKey && CBZ.prisonStaffKey());
      if (!keys || staff) return { verb: "Open" };
      if (keys.indexOf("Keycard") >= 0 && CBZ.game && CBZ.game.hasKey) return { verb: "Swipe" };
      return { verb: "Unlock" };
    }
    if (doorBeat(s)) return null;
    const keys = doorKeys(s);
    return { verb: "Locked", sub: keys ? keys[0] : "", locked: true };
  }
  // a refused hand on a locked door: the lock rattles / the reader clicks
  function doorDeny(s) {
    const p = doorPoint(s);
    if (p && CBZ.worldSfx) CBZ.worldSfx("switch", p.x, p.z, { y: p.y, ref: 6, volume: 0.45, gap: 0.5 });
  }
  // a tapped door shows its verb on the leaf for a moment (touch only)
  const doorShown = { s: null, until: 0 };
  CBZ.prisonDoorShow = function (id, ms) {
    const s = doorById(id);
    doorShown.s = s; doorShown.until = performance.now() + (ms || 1800);
  };
  CBZ.prisonDoorList = function () { return doorSpecs; };
  CBZ.prisonDoorLatched = function (id) { const s = doorById(id); return !!(s && s._latch); };
  CBZ.prisonDoorToggle = function (id) {
    const s = doorById(id);
    return s ? doorAct(s, !doorIsOpen(s)) : null;
  };
  CBZ.prisonDoorSet = function (id, v) { const s = doorById(id); return s ? doorAct(s, !!v) : null; };
  CBZ.prisonDoorNearest = function () { const t = doorTarget(false); return t && doorIsOpen(t.s) ? t.s : null; };
  // The @fn a pill would fire, and the function the [E] branch calls. Named on
  // CBZ so a tap, a key and a headless probe are provably the same code.
  CBZ.prisonDoorCloseNearest = function () {
    const t = doorTarget(true);
    return t && doorIsOpen(t.s) ? doorAct(t.s, false) : null;
  };
  // THE ONE DOOR VERB: the door in front of you, opened if it is shut and
  // shut if it is open — the pill pinned on the leaf fires this.
  CBZ.prisonDoorVerbNearest = function () {
    const t = doorTarget(true);
    if (!t) return null;
    const v = doorVerb(t.s);
    if (!v) return null;
    return doorAct(t.s, !doorIsOpen(t.s));
  };
  /* WHERE A DOOR IS, FOR A FINGER. The nearest slab of it on the floor plan
     (a 2.4 m pair is as near as its near jamb, not its middle), and which
     door's OPENING a ray goes through. A door that stands open is a hole with
     its leaves folded out of the way: a tap on the doorway used to go through
     it and land on a man or another door forty metres down the yard, so a door
     you had opened could not be shut again. The opening is the door. Only the
     one you are stood at (within `reach`), never one between you and the
     camera behind your back. -> { s, t } with t the ray's own length. */
  CBZ.prisonDoorDist = function (id) {
    const s = doorById(id), P = player && player.pos;
    if (!s || !P) return Infinity;
    const b = doorBoxes(s);
    let d = Infinity;
    for (let i = 0; i < b.length; i++) d = Math.min(d, slabDist(b[i], P.x, P.z));
    return d < Infinity ? d : Math.sqrt(doorD2(s));
  };
  const _rayAt = { x: 0, y: 0, z: 0 };
  function rayBox(r, x0, y0, z0, x1, y1, z1) {
    const o = r.origin, d = r.direction;
    let a = 0, b = Infinity;
    for (let k = 0; k < 3; k++) {
      const oo = k === 0 ? o.x : k === 1 ? o.y : o.z, dd = k === 0 ? d.x : k === 1 ? d.y : d.z;
      const lo = k === 0 ? x0 : k === 1 ? y0 : z0, hi = k === 0 ? x1 : k === 1 ? y1 : z1;
      if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return -1; continue; }
      let p = (lo - oo) / dd, q = (hi - oo) / dd;
      if (p > q) { const w = p; p = q; q = w; }
      if (p > a) a = p;
      if (q < b) b = q;
      if (a > b) return -1;
    }
    return a;
  }
  CBZ.prisonDoorwayHit = function (ray, reach) {
    const P = player && player.pos;
    if (!P || !ray) return null;
    reach = reach || 3.2;
    let s = null, best = Infinity;
    for (let i = 0; i < doorSpecs.length; i++) {
      const q = doorSpecs[i];
      if (doorGone(q)) continue;
      const b = doorBoxes(q);
      for (let j = 0; j < b.length; j++) {
        const c = b[j];
        if (slabDist(c, P.x, P.z) > reach) continue;
        const fy = doorFloor(q, c);
        if (Math.abs(fy - (P.y || 0)) > 1.2) continue;
        const y1 = Math.min(fy + 3.2, c.y1 != null ? c.y1 : fy + 2.4);
        const t = rayBox(ray, c.minX, fy, c.minZ, c.maxX, y1, c.maxZ);
        if (t < 0 || t >= best) continue;
        // on the far side of you from the lens, or you are standing in it
        _rayAt.x = ray.origin.x + ray.direction.x * t - P.x;
        _rayAt.z = ray.origin.z + ray.direction.z * t - P.z;
        if (slabDist(c, P.x, P.z) > 0.35 && _rayAt.x * ray.direction.x + _rayAt.z * ray.direction.z < 0) continue;
        best = t; s = q;
      }
    }
    return s ? { s: s, t: best } : null;
  };

  /* ONE WAY TO ASK A DOOR ANYTHING, for everybody who is not the player's own
     hand: the schedule, an officer on a round, a man on his way to work.
       isOpen(id)          it stands open (or is a hole)
       canPass(id, who)    may this body go through it now, opening it himself
                           if he must (no `who`: the player)
       open / close(id, who)  who opens it if he may; without a `who` it is
                           the control room's release, which asks nobody.
                           -> true when the door ends up as asked
     The leaf, the steel, the sound and the sight line all follow from the
     door's own body (world/corridorkit.js hang, world/cellblock.js runLeaf). */
  function mayPass(s, who) {
    if (doorGone(s) || doorIsOpen(s)) return true;
    if (!who || who === player) return doorCred(s);
    const B = CBZ.bodyDoors;
    return !!(B && B.prisonMay && B.prisonMay(s, who));
  }
  function moveFor(id, want, who) {
    const s = doorById(id);
    if (!s) return false;
    if (doorGone(s)) return want;
    if (doorIsOpen(s) === want) return true;
    if (who === player) { const r = doorAct(s, want); return r === "opened" || r === "closed"; }
    if (want && who && !mayPass(s, who)) return false;
    dsafe(function () { return s.npcSet ? s.npcSet(want) : s.set(want); }, false);
    return doorIsOpen(s) === want;
  }
  CBZ.prisonDoors = {
    get: doorById,
    isOpen: function (id) { const s = doorById(id); return !!s && (doorGone(s) || doorIsOpen(s)); },
    canPass: function (id, who) { const s = doorById(id); return !s || mayPass(s, who); },
    open: function (id, who) { return moveFor(id, true, who); },
    close: function (id, who) { return moveFor(id, false, who); },
  };
  // what the leaf in front of you says right now (the census reads this)
  CBZ.prisonDoorTarget = function () {
    const t = doorTarget(true);
    if (!t) return null;
    const v = doorVerb(t.s);
    return { id: t.s.id, d: t.d, at: t.at, verb: v ? v.verb : null, sub: v ? v.sub || "" : "" };
  };
  /* THE RATCHET. `doors` is every declared leaf; `closeable` is the number
     that expose the verb RIGHT NOW (open, not blown: closing takes no key) and
     is the number the owner asked to stop being zero. `latched` may only be
     non-zero while the player is stood at a door he shut himself. */
  CBZ.prisonDoorAudit = function () {
    const rows = [];
    let open = 0, gone = 0, cred = 0, latched = 0, closeable = 0;
    for (let i = 0; i < doorSpecs.length; i++) {
      const s = doorSpecs[i];
      const o = doorIsOpen(s), g2 = doorGone(s), c = doorCred(s), l = !!s._latch;
      if (o) open++;
      if (g2) gone++;
      if (c) cred++;
      if (l) latched++;
      if (o && !g2) closeable++;                        // closing asks for no key (doorAct)
      // -1 = the spec declares no collider; otherwise 1 when the leaf is
      // solid right now. A closed door must read 1, an open one 0.
      let col = -1;
      if (s.col) {
        const cc = dsafe(function () { return s.col(); }, null);
        if (cc) col = CBZ.colliders.indexOf(cc) >= 0 ? 1 : 0;
      }
      rows.push({ id: s.id, open: o, gone: g2, cred: c, latch: l, col: col,
        keys: doorKeys(s), d: Math.round(Math.sqrt(doorD2(s)) * 10) / 10 });
    }
    return { doors: doorSpecs.length, open: open, blown: gone, credentialed: cred,
      latched: latched, closeable: closeable, rows: rows };
  };

  /* The [E] half. Runs from updateInteractions.
     OWNER (2026-09-28): "the cop should be able to open one on his own." The
     verb used to be CLOSE only — a door opened by approach or not at all —
     so the officer stood at a racked cell with the keys on his belt and no
     way to use them. Now the door in front of you says what it will do,
     "Open" or "Close", pinned on the leaf, and it is a BOUND pill: its key
     fires only while it is the prompt shown, so a bunk or a man beside the
     door never gets the same press. On touch the same pill is the button
     (a tap on the bars still works too: systems/touch.js ends in doorAct). */
  function doorVerbPrompt() {
    // updateInteractions runs in the CITY too (its mode gate is the win check
    // at the bottom), and the compound shares the city's coordinate space
    // near the origin — so without this a city walk past z=-8 would be
    // offered the yard checkpoint. The tap path carries the same guard.
    if (!CBZ.game || CBZ.game.mode !== "escape") return;
    const t = doorTarget(true);
    if (!t) return;
    const v = doorVerb(t.s);
    if (!v) return;
    /* TOUCH: NOTHING UNTIL YOU TOUCH IT (owner, 2026-09-30). On a touchscreen
       the door IS the button (systems/touch.js taps it open or shut through
       prisonDoorToggle), so no pill floats on it while you walk by. A tap the
       lock refuses shows its word on the leaf for a moment instead. */
    if (onTouch() && !(doorShown.s === t.s && performance.now() < doorShown.until)) return;
    // reach was proven by doorTarget against the door's own slab. An OPEN door
    // you are facing at arm's reach owns [E]: the man on the bunk in another
    // man's cell used to win the press, so only your own (empty) cell shut
    const closing = v.verb === "Close";
    CBZ.prisonPrompt("door", "@prisonDoorVerbNearest", v.verb,
      { at: t.at, d2: closing ? Math.min(t.d * t.d, 0.0004) : t.d * t.d, bind: true, sub: v.sub || undefined, noReach: true,
        box: doorBoxFn(t.s) });
  }
  /* THE DOOR'S OWN FOOTPRINT ON THE GLASS, so its verb goes BESIDE it (owner:
     "to the side ... it can't block them at all"): the doorway's shut slab
     (its frame, s.cols()/s.col()) plus the leaf mesh where it stands now (an
     open leaf has slid or swung off the slab). One function per door, so the
     layout's side memory is per door. */
  const _dbox = new THREE.Box3();
  function doorBoxFn(s) {
    if (s._promptBox) return s._promptBox;
    s._promptBox = function () {
      const out = [];
      const cols = doorBoxes(s);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const fy = doorFloor(s, c);
        const y0 = c.y0 != null ? c.y0 : fy, y1 = c.y1 != null ? c.y1 : (c.top != null ? c.top : fy + 2.3);
        out.push({ minX: c.minX, maxX: c.maxX, minY: Math.max(fy, y0), maxY: Math.min(y1, fy + 3), minZ: c.minZ, maxZ: c.maxZ });
      }
      const meshes = dsafe(function () { return s.pick ? s.pick() : null; }, null);
      for (let i = 0; meshes && i < meshes.length; i++) {
        const m = meshes[i];
        if (!m || !m.isObject3D || !m.visible) continue;
        _dbox.makeEmpty();
        _dbox.setFromObject(m);
        if (_dbox.isEmpty()) continue;
        const B = _dbox;
        if (B.max.x - B.min.x > 8 || B.max.y - B.min.y > 6 || B.max.z - B.min.z > 8) continue;   // a whole wing, not a leaf
        out.push({ minX: B.min.x, maxX: B.max.x, minY: B.min.y, maxY: B.max.y, minZ: B.min.z, maxZ: B.max.z });
      }
      return out;
    };
    return s._promptBox;
  }

  /* LATCH UPKEEP. Order 41.46 sits AFTER every door tick (gunroom 41,
     adminwing 41.4, prisonwings 41.44) so a latch set at order 40 is read by
     all of them before it can be cleared in the same frame. */
  CBZ.onUpdate(41.46, function () {
    if (!doorSpecs.length) return;
    const gm = CBZ.game;
    const live = !!(gm && gm.mode === "escape" && gm.state === "playing");
    for (let i = 0; i < doorSpecs.length; i++) {
      const s = doorSpecs[i];
      if (!s._latch) continue;
      if (!live || doorIsOpen(s)) { s._latch = false; continue; }   // somebody opened it
      const r = (s.autoR || 2.5) + LATCH_PAD;
      if (doorD2(s) > r * r) s._latch = false;                      // you walked away
    }
  });

  /* ---- THE VERBS, EXTRACTED ------------------------------------------------
     Each of these was written inline inside the `if (CBZ.keys["e"])` branch it
     still serves. They are lifted out UNCHANGED so the key path and the pill
     tap run the one implementation — a polled key cannot reach a synthesized
     keydown (see the block comment above), so the pill needs a named function,
     and two copies of a verb is exactly how a tap drifts from a keypress.
     Each re-validates its own preconditions: a pill is a DOM object that can
     outlive the frame that armed it by one tick, and must never fire stale. */
  let armedVent = null, armedVentT = 0;

  function sabotagePower() {
    const breaker = CBZ.breaker;
    if (!breaker || breaker.sabotaged) return;
    const bdx = player.pos.x - breaker.x, bdz = player.pos.z - breaker.z;
    if (bdx * bdx + bdz * bdz >= 1.8) return;
    breaker.sabotaged = true;
    breaker.timer = 20;
    breaker.light.material.color.setHex(0xff3b3b);
    breaker.light.material.emissive.setHex(0xff0000);
    if (breaker.setOpen) breaker.setOpen(true);          // the cabinet door hangs open on its hinge
    if (CBZ.ceilingLamp) {
      CBZ.ceilingLamp.material.color.setHex(0x2b2b2b);
      CBZ.ceilingLamp.material.emissive.setHex(0x000000);
    }
    // NINETEEN LAMPS AND THREE CAMERAS GO OUT ON THIS FRAME. "POWER OUT!" was
    // a caption on the single most visible event in the prison, and the
    // explainer under it ("…deactivated for 20s") was the mechanic reading
    // itself out. What was missing is the only thing a hand on a breaker
    // actually makes: the THROW. Your own hand, so the global surface.
    if (CBZ.sfx) CBZ.sfx("switch");
  }

  /* ============================================================
     THE VENTS: A GRILLE YOU TAKE OFF, A DUCT YOU CRAWL.

     OWNER (2026-09-28): "vents, and the buttons to jump into vents are also
     dumb." What he was looking at: a pill reading "Enter / to Armory Duct"
     over a grille that was a picture on the wall, and a tap that blacked the
     screen and dropped him in another building. Now:

     1. THE GRILLE IS SCREWED ON (world/ventilation.js's louvre panel, world/
        escape_routes.js's hatch lid: vent.cover). At a closed grille the verb
        over it is "Unscrew" if you carry a flat blade (a shiv, a razor, a
        hacksaw blade, a pick, a hatchet: BLADES) or "Pry" with bare hands.
        The work is the play: he kneels and turns four screws out one at a
        time, or wrenches the sheet off, which anyone near hears and comes to
        look at. A screw that is out stays out. Seen with your hands on it = a
        report and heat, as at the culvert saw (systems/escapeplan.js). The panel
        is then set down against the wall, the lid slid aside, for the rest
        of the run.
     2. AN OPEN GRILLE OFFERS "Crawl" (or "Climb in" at a floor hatch), with
        where it goes as the small second line.
     3. THE CRAWL IS A BODY, NOT A FADE. This file takes the player's body
        (the `_doorArc` seam systems/physics.js and entities/moves_posture.js
        already share) and the lens (CBZ.cineCam, the one scripted-camera
        channel systems/camera.js reads): he goes down PRONE (character.js's
        own crawl pose, paddling), crawls to the grille and head first into
        the duct mouth with the camera low behind him; then crawls a stretch
        of real galvanised duct (CBZ.ventDuct, world/ventilation.js) with the
        camera behind his boots toward the light of the far grille; then
        comes out of the far grille head first, pushes its panel off, and
        gets up. A floor hatch is climbed down into and up out of. No black
        card, no teleport you can see.
     The tower ladders are not vents: they are climbed (systems/climb.js).
     ============================================================ */
  const BLADES = ["Shiv", "Shank", "Razor Blade", "Hacksaw Blade", "Lockpick", "Hatchet", "Pickaxe"];
  const VENT_REACH2 = 1.6;
  function ventTool() {
    const e = CBZ.econ;
    if (!e || !e.hasItem) return null;
    for (let i = 0; i < BLADES.length; i++) if (e.hasItem(BLADES[i])) return BLADES[i];
    return null;
  }
  function ventD2(v) { const dx = player.pos.x - v.x, dz = player.pos.z - v.z; return dx * dx + dz * dz; }
  function uprightGuard(gd) {
    return !!(gd && gd.group && !gd.dead && !(gd.ko > 0) && !gd.asleep && !gd.tied && !(gd.bribed > 0));
  }
  function guardOnYou(hearR) {
    const list = CBZ.guards || [];
    for (let i = 0; i < list.length; i++) {
      const gd = list[i];
      if (!uprightGuard(gd)) continue;
      if (hearR > 0) {
        const dx = gd.group.position.x - player.pos.x, dz = gd.group.position.z - player.pos.z;
        if (dx * dx + dz * dz < hearR * hearR) return gd;
      }
      if (CBZ.guardSees) { try { if (CBZ.guardSees(gd)) return gd; } catch (e) {} }
    }
    return null;
  }

  // ---- 1. taking the grille off -------------------------------------------
  // The hands, the tool, the four screws one after another (or the sheet
  // wrenched off bare handed) are systems/prisonwork.js's rig. This file says
  // when, what being seen at it costs, and what an open grille then is.
  const VW = { vent: null, tool: null };
  function ventWorkStart(v) {
    const R = CBZ.prisonWork;
    if (!v || !v.cover || v.cover.open || VW.vent || CBZ.crawling || !R || R.busy()) return;
    if (ventD2(v) >= VENT_REACH2) return;
    const tool = ventTool();
    const ok = R.start(R.grille(v, tool, {
      // caught with your hands on it
      seen: function () {
        if (!guardOnYou(0)) return false;
        if (CBZ.reportCrime) { try { CBZ.reportCrime(25, { type: "steal" }); } catch (e) {} }
        if (CBZ.addHeat) CBZ.addHeat(18);
        return true;
      },
      onEnd: function (done) {
        VW.vent = null;
        if (!done || v.cover.open) return;
        const at = ventPoint(v);
        v.cover.set(true);
        if (CBZ.worldSfx) CBZ.worldSfx("shell", at.x, at.z, { y: 0.2, ref: tool ? 3 : 7, volume: tool ? 0.3 : 0.6, gap: 0.2 });
      },
    }));
    if (ok) { VW.vent = v; VW.tool = tool; }
  }
  // a new run puts every grille back on (g.elapsed restarts at resetGame)
  let ventRunE = 0;
  function ventRunWatch() {
    const e = g.elapsed || 0;
    if (e + 1e-6 < ventRunE) {
      const vs = CBZ.vents || [];
      for (let i = 0; i < vs.length; i++) { vs[i].screws = vs[i].bent = 0; if (vs[i].cover && vs[i].cover.open) vs[i].cover.set(false); }
      VW.vent = null;
    }
    ventRunE = e;
  }

  // ---- 2. a HIDDEN hatch (world/escape_routes.js opts.hidden) has no mouth
  //      to crawl through: the dark of the shaft is the cut
  function ventFade(vent) {
    if (!vent || !vent.dest || CBZ.crawling) return;
    CBZ.crawling = true;
    if (fadeEl) fadeEl.style.opacity = "1";
    setTimeout(() => {
      player.pos.set(vent.dest.x, vent.dest.y, vent.dest.z);
      if (CBZ.playerChar) CBZ.playerChar.group.position.copy(player.pos);
      setTimeout(() => { if (fadeEl) fadeEl.style.opacity = "0"; CBZ.crawling = false; }, 300);
    }, 200);
  }

  // ---- 3. the crawl ----------------------------------------------------------
  const CR = { on: false, ph: "", t: 0, from: null, to: null, e0: 0, fp: false,
    sx: 0, sz: 0, yaw: 0, s: 0, ductT: 0, speed: 0 };
  const CRAWL_V = 0.85;                 // m/s on elbows and knees
  const HEAD = 0.8, FEET = 0.9;         // prone plank: head ahead of the rig origin, feet behind
  const _dp = {};
  function lens(x, y, z, lx, ly, lz, snap) {
    let c = CBZ.cineCam;
    if (!c) c = CBZ.cineCam = { active: false, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, snap: false };
    c.active = true;
    c.x = x; c.y = y; c.z = z; c.lx = lx; c.ly = ly; c.lz = lz;
    if (snap) c.snap = true;
  }
  function smooth(a, b, u) { const t = Math.max(0, Math.min(1, (u - a) / (b - a))); return t * t * (3 - 2 * t); }
  function yawTo(dx, dz) { return Math.atan2(dx, dz); }
  function turn(a, b, k) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; }
  // put the body where the crawl says, in the pose it says, and animate it
  function pose(x, y, z, yaw, speed, prone, dt, stand) {
    player.pos.set(x, y, z);
    player.vy = 0; player.speed = speed;
    player.prone = !!prone; player.crouch = !prone && !stand;
    const pc = CBZ.playerChar;
    if (!pc) return;
    pc.slidePose = false; pc.pronePose = !!prone; pc.crouch = !prone && !stand;
    pc.group.rotation.y = yaw;
    if (pc.group.rotation.x) pc.group.rotation.x = 0;
    if (CBZ.animChar) CBZ.animChar(pc, speed, dt);
    const sink = ((CBZ.charProneSink && CBZ.charProneSink(pc)) || 0.62) * (pc._proneB || 0);
    pc.group.position.set(x, y - sink, z);
  }

  function crawlVent(vent) {
    if (!vent || !vent.dest || CBZ.crawling || CR.on) return;
    if (vent.cover && !vent.cover.open) return;          // screwed on: take it off first
    // the culvert only goes when nobody is watching the ditch
    if (CBZ.escapePlan && !CBZ.escapePlan.mayCrawl(vent)) return;
    const a = vent.mouth, b = vent.dest.mouth;
    if (!a || !b) { ventFade(vent); return; }            // a hidden hatch has no mouth to crawl out of
    CR.on = true; CR.from = vent; CR.to = vent.dest;
    CR.ph = "down"; CR.t = 0; CR.e0 = g.elapsed || 0;
    CR.sx = player.pos.x; CR.sz = player.pos.z;
    CR.yaw = CBZ.playerChar ? CBZ.playerChar.group.rotation.y : 0;
    // the duct is as long as the run is far, within reason
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    CR.ductT = Math.max(2.4, Math.min(4.2, dist / 4));
    CBZ.crawling = true;
    if (CBZ.prisonPartner) CBZ.prisonPartner.follow(vent);          // whoever is with you, if he has the nerve
    VW.vent = null;
    player._doorArc = true; player._doorArcOwner = "vent";
    CR.fp = !!(CBZ.fpsActive && CBZ.fpsActive());
    if (CR.fp && CBZ.setFPS) CBZ.setFPS(false);
    if (CBZ.sfx) CBZ.sfx("cloth", { volume: 0.5 });
  }
  function crawlRelease() {
    CR.on = false; CR.ph = "";
    if (CBZ.ventDuct) CBZ.ventDuct.show(false);
    if (CBZ.cineCam) { CBZ.cineCam.active = false; CBZ.cineCam.snap = false; }
    if (player._doorArcOwner === "vent") { player._doorArc = false; player._doorArcOwner = null; }
    player.prone = false; player.crouch = !(CR.to && CR.to.mouth && CR.to.mouth.kind === "floor");      // (out of a shaft he is on his feet)
    if (CBZ.playerChar) CBZ.playerChar.pronePose = false;
    CBZ.crawling = false;
    if (CR.fp && CBZ.setFPS) CBZ.setFPS(true);
    CR.fp = false;
  }
  // where the far end leaves you standing: the far vent's own crawl point
  function landAt(v) {
    const m = v.mouth;
    if (m && m.kind === "floor") { const o = m.off || { x: -1, z: 0 }, r = (m.size || 1.4) * 0.5 + 0.45; return { x: m.x + o.x * r, z: m.z + o.z * r }; }
    if (m) return { x: m.x + m.nx * 1.35, z: m.z + m.nz * 1.35 };
    return { x: v.x, z: v.z };
  }

  function crawlTick(dt) {
    if (!CR.on) return;
    // a new run, a death or a knockout mid-crawl: hand the body straight back
    if ((g.elapsed || 0) + 1e-6 < CR.e0 || player.dead || g.mode !== "escape") {
      if (player.pos.y < -20) { const L = landAt(CR.to); player.pos.set(L.x, (CR.to.mouth && CR.to.mouth.y > 0.5 ? 0 : (CR.to.mouth ? CR.to.mouth.y || 0 : 0)), L.z); }
      crawlRelease();
      return;
    }
    CR.t += dt;
    const a = CR.from.mouth, b = CR.to.mouth;
    const fy = a.kind === "floor" ? (a.y || 0) : 0;
    if (CR.ph === "down" || CR.ph === "in") {
      if (a.kind === "floor") return floorIn(a, dt);
      return wallIn(a, dt, fy);
    }
    if (CR.ph === "duct") return ductRun(dt);
    if (CR.ph === "out") {
      if (b.kind === "floor") return floorOut(b, dt);
      return wallOut(b, dt);
    }
    if (CR.ph === "up") {
      const L = landAt(CR.to);
      pose(L.x, b.kind === "floor" ? (b.y || 0) : 0, L.z, CR.yaw, 0, false, dt, b.kind === "floor");
      if (CR.t >= 0.45) crawlRelease();
    }
  }

  // HORIZONTAL MOUTH (a wall grille, the culvert bore): get down facing it,
  // crawl to it and in, head first, lifting onto the sill as the chest
  // reaches it. The camera starts low behind him and ends a hand's breadth
  // off the duct mouth, looking into the dark.
  function wallIn(m, dt, fy) {
    const ix = -m.nx, iz = -m.nz;                         // into the wall
    const wantYaw = yawTo(ix, iz);
    const ex = m.x + ix * 0.4, ez = m.z + iz * 0.4;       // end: head and shoulders deep in, boots on the sill (the wall is only 0.5 m thick)
    // two legs: square up in front of the mouth, then straight in, so the
    // body never cuts into the wall beside the opening
    const ax = m.x + m.nx * (HEAD + 0.35), az = m.z + m.nz * (HEAD + 0.35);
    const l1 = Math.hypot(ax - CR.sx, az - CR.sz), l2 = Math.hypot(ex - ax, ez - az);
    const total = Math.max(0.3, l1 + l2);
    if (CR.ph === "down") {
      CR.yaw = turn(CR.yaw, wantYaw, 1 - Math.pow(0.001, dt));
      pose(CR.sx, fy, CR.sz, CR.yaw, 0, true, dt);
      lensBehind(CR.sx, fy, CR.sz, m, 0);
      if (CR.t >= 0.5) { CR.ph = "in"; CR.t = 0; }
      return;
    }
    const d = Math.min(total, CR.t * CRAWL_V), u = d / total;
    const k1 = l1 > 1e-3 ? Math.min(1, d / l1) : 1, k2 = l2 > 1e-3 ? Math.max(0, Math.min(1, (d - l1) / l2)) : 1;
    const x = d < l1 ? CR.sx + (ax - CR.sx) * k1 : ax + (ex - ax) * k2;
    const z = d < l1 ? CR.sz + (az - CR.sz) * k1 : az + (ez - az) * k2;
    // distance from the head to the wall plane decides the lift onto the sill
    const headOut = (x - m.x) * m.nx + (z - m.z) * m.nz - HEAD;
    const y = fy + (m.sill - fy) * (1 - smooth(0.05, 0.5, headOut));
    CR.yaw = turn(CR.yaw, wantYaw, 1 - Math.pow(0.001, dt));
    pose(x, y, z, CR.yaw, CRAWL_V, true, dt);
    lensBehind(x, y, z, m, smooth(0.45, 1, u));
    if (CR.t % 0.6 < dt && CBZ.sfx) CBZ.sfx("cloth", { volume: 0.25 });
    // a hole through one wall has no duct in it: his head is already out the other side
    if (u >= 1 && CR.from.through) { CR.ph = "out"; CR.t = 0; return; }
    if (u >= 1) { CR.ph = "duct"; CR.t = 0; CR.s = 1.8; if (CBZ.ventDuct) CBZ.ventDuct.show(true); }
  }
  function lensBehind(x, y, z, m, k) {
    // behind and above the crawling body, blended toward the duct mouth
    const bx = x + m.nx * 1.9, by = y + 1.05, bz = z + m.nz * 1.9;
    const mx = m.x + m.nx * 0.32, my = m.y + 0.02, mz = m.z + m.nz * 0.32;
    const lx0 = x - m.nx * 0.6, ly0 = y + 0.25, lz0 = z - m.nz * 0.6;
    const lx1 = m.x - m.nx * 2, ly1 = m.y - 0.05, lz1 = m.z - m.nz * 2;
    lens(bx + (mx - bx) * k, by + (my - by) * k, bz + (mz - bz) * k,
      lx0 + (lx1 - lx0) * k, ly0 + (ly1 - ly0) * k, lz0 + (lz1 - lz0) * k, false);
  }

  /* DOWN A SHAFT AND UP IT ON HIS HANDS. He stepped onto the open hole, stood on nothing
     and went down like a lift, and came up like one. Now he turns his back to it at the
     edge and lets himself down with both palms on the curb; coming out he presses
     himself up on straight arms, gets a knee over the edge and stands up off it.
       shaft(v): 0 hanging out of sight .. 1 standing on the floor; o: the side he is on */
  const _ch = new window.THREE.Vector3();
  function shaftLeg(pc, side, rx, kn, w) {
    const l = pc.parts && pc.parts[side], k = pc.low && pc.low[side]; if (!l || !k || !(w > 0)) return;
    l.rotation.x += (rx - l.rotation.x) * w; l.rotation.z += (0 - l.rotation.z) * w; k.rotation.x += (kn - k.rotation.x) * w;
  }
  function shaft(m, f, v, ox, oz, dt, who) {                    // (who: a man going down it after you, systems/prisonpartner.js)
    const r = (m.size || 1.4) * 0.5, press = smooth(0, 0.45, v), knee = smooth(0.42, 0.66, v), up = smooth(0.68, 1, v);
    const d = (r - 0.36) + 0.20 * knee + (0.36 + 0.45 - 0.20) * up, y = f - 1.95 + 0.33 * smooth(0, 0.25, v) + 0.88 * press + 0.30 * knee + 0.44 * up;
    const yaw = yawTo(ox, oz), pc = who ? who.char : CBZ.playerChar, A = CBZ.charArmTo;
    if (who) {
      who.group.position.set(m.x + ox * d, y, m.z + oz * d); who.group.rotation.y = yaw;
      if (CBZ.animChar) CBZ.animChar(pc, 0, dt);
    } else { CR.yaw = yaw; pose(m.x + ox * d, y, m.z + oz * d, yaw, 0, false, dt, true); }
    if (!pc || !pc.parts || !pc.body) return;
    const hold = smooth(0.0, 0.08, v) * (1 - smooth(0.76, 0.90, v)), lean = 0.12 + 0.34 * press + 0.42 * knee, legs = 1 - smooth(0.84, 1, v);
    pc.body.rotation.x += (lean * (1 - up) - pc.body.rotation.x) * legs; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(pc);
    // one knee comes up onto the edge, then that foot; the other leg hangs, and follows
    shaftLeg(pc, "ll", -0.12 - 1.55 * knee + 0.95 * up, 0.25 + 1.75 * knee - 1.05 * up, legs);
    shaftLeg(pc, "rl", 0.10 - 0.05 * press - 0.55 * up, 0.35 + 0.25 * knee + 0.45 * up, legs);
    if (hold > 0.01 && A) {
      const sy = Math.sin(yaw), cy = Math.cos(yaw), q = r + 0.07;
      const at = function (s) { return _ch.set(m.x + ox * q + cy * 0.25 * s, f + 0.06, m.z + oz * q - sy * 0.25 * s); };
      pc.group.updateMatrixWorld(true);
      try { A(pc, at(1), "l", hold); A(pc, at(-1), "r", hold); } catch (e) {}
      if (pc.setHandPose) pc.setHandPose("both", hold > 0.4 ? "open" : "relaxed");
    }
  }
  // FLOOR MOUTH: turn round at its edge and down it. The camera
  // looks down over your shoulder and follows you into the shaft.
  function floorIn(m, dt) {
    const f = m.y || 0;
    let bx = CR.sx - m.x, bz = CR.sz - m.z; const bl = Math.hypot(bx, bz);
    if (bl < 0.05) { bx = 1; bz = 0; } else { bx /= bl; bz /= bl; }
    const cx = m.x + bx * 1.3, cz = m.z + bz * 1.3;                  // camera side: where he came from
    const e = (m.size || 1.4) * 0.5 + 0.45;
    if (CR.ph === "down") {
      const u = smooth(0, 0.6, CR.t);
      CR.yaw = turn(CR.yaw, yawTo(bx, bz), 1 - Math.pow(0.0004, dt));
      pose(CR.sx + (m.x + bx * e - CR.sx) * u, f, CR.sz + (m.z + bz * e - CR.sz) * u, CR.yaw, 1.2 * (1 - u), false, dt, true);
      lens(cx + bz * 1.5, f + 1.9, cz - bx * 1.5, m.x, f + 0.3, m.z, false);
      if (CR.t >= 0.65) { CR.ph = "in"; CR.t = 0; }
      return;
    }
    const u = Math.min(1, CR.t / 1.4), lx = cx + bz * 1.5, lz = cz - bx * 1.5, k = smooth(0.55, 1, u);
    shaft(m, f, 1 - u, bx, bz, dt);
    lens(lx + (m.x - lx) * k * 0.8, f + 1.9 - 1.3 * k, lz + (m.z - lz) * k * 0.8, m.x, f + 0.3 - 1.4 * k, m.z, false);
    if (u >= 1) { CR.ph = "duct"; CR.t = 0; CR.s = 1.8; if (CBZ.ventDuct) CBZ.ventDuct.show(true); }
  }

  // THE DUCT: prone, down the galvanised run toward the far grille's light,
  // the lens low behind his boots. The body is 70 m under the compound here,
  // out of every guard's sight and every camera's.
  function ductRun(dt) {
    const D = CBZ.ventDuct;
    if (!D) { CR.ph = "out"; CR.t = 0; return; }
    CR.s += 1.0 * dt;
    const p = D.at(CR.s, _dp);
    pose(p.x, p.y, p.z, D.yaw, 1.0, true, dt);
    const c = D.at(CR.s - 1.3, {}), l = D.at(CR.s + 2.5, {});
    lens(c.x, c.y + 0.5, c.z, l.x, l.y + 0.3, l.z, CR.t < dt * 1.5);
    if (CR.t % 0.6 < dt && CBZ.sfx) CBZ.sfx("cloth", { volume: 0.3 });
    if (CR.t >= CR.ductT) {
      D.show(false);
      CR.ph = "out"; CR.t = 0;
      if (CR.to.cover && !CR.to.cover.open) {
        CR.to.cover.set(true);                            // shoved out from inside
        const b = CR.to.mouth;
        if (CBZ.worldSfx) CBZ.worldSfx("shell", b.x, b.z, { y: 0.3, ref: 6, volume: 0.55, gap: 0.2 });
      }
    }
  }

  // HORIZONTAL EXIT: head first out of the far grille. The first frame is
  // his eyes at the mouth looking out into the room; the lens then backs
  // out ahead of him and turns to watch him come out of the wall.
  function wallOut(m, dt) {
    const ox = m.nx, oz = m.nz;
    const yaw = yawTo(ox, oz);
    const sx = m.x - ox * 0.6, sz = m.z - oz * 0.6;       // start: boots inside the wall, head at the mouth
    const L = landAt(CR.to);
    const total = Math.max(0.3, Math.hypot(L.x - sx, L.z - sz));
    const d = Math.min(total, CR.t * CRAWL_V), u = d / total;
    const x = sx + (L.x - sx) * u, z = sz + (L.z - sz) * u;
    const feetOut = (x - m.x) * ox + (z - m.z) * oz - FEET;      // how far the boots are past the wall plane
    const y = m.sill * (1 - smooth(0.0, 0.6, feetOut));
    CR.yaw = yaw;
    pose(x, y, z, yaw, CRAWL_V, true, dt);
    // side of the room to stand the lens: across the grille's face
    const sd = { x: -oz, z: ox };
    const hx = x + ox * HEAD, hz = z + oz * HEAD;
    const k = smooth(0.12, 0.7, u);
    const px0 = m.x + ox * 0.3, py0 = m.y + 0.05, pz0 = m.z + oz * 0.3;
    const px1 = m.x + ox * 2.6 + sd.x * 0.9, py1 = 1.3, pz1 = m.z + oz * 2.6 + sd.z * 0.9;
    const lx0 = m.x + ox * 3, ly0 = m.y - 0.1, lz0 = m.z + oz * 3;
    lens(px0 + (px1 - px0) * k, py0 + (py1 - py0) * k, pz0 + (pz1 - pz0) * k,
      lx0 + (hx - lx0) * k, ly0 + (y + 0.25 - ly0) * k, lz0 + (hz - lz0) * k, CR.t < dt * 1.5);
    if (CR.t % 0.6 < dt && CBZ.sfx) CBZ.sfx("cloth", { volume: 0.25 });
    if (u >= 1) { CR.ph = "up"; CR.t = 0; }
  }

  // FLOOR EXIT: up out of the shaft, then a step off the hatch.
  function floorOut(m, dt) {
    const f = m.y || 0;
    const L = landAt(CR.to);
    const o = m.off || { x: -1, z: 0 };
    const cx = m.x + o.x * 1.4 + o.z * 0.8, cz = m.z + o.z * 1.4 - o.x * 0.8;   // over the side he steps off to
    const u = Math.min(1, CR.t / 1.8), rise = smooth(0, 0.7, u), ol = Math.hypot(o.x, o.z) || 1;
    shaft(m, f, u, o.x / ol, o.z / ol, dt);
    lens(cx, f + 1.8, cz, m.x, f + 0.3 * rise, m.z, CR.t < dt * 1.5);
    if (u >= 1) { CR.ph = "up"; CR.t = 0; }
  }

  // updateInteractions stops running outside a live prison, so a quit to
  // the menu or a mode switch mid-crawl would strand the body it owns.
  CBZ.onAlways(40.5, function () {
    if (!CR.on) return;
    if (g.mode !== "escape" || g.state === "idle") crawlRelease();
  });

  // The @fn targets a pill fires. Named on CBZ because touch.js's pill
  // router resolves data-tfn straight off the namespace.
  CBZ.prisonSabotagePower = sabotagePower;
  CBZ.prisonVentCrawl = function () { crawlVent(armedVent); };
  CBZ.prisonVentWork = function () { ventWorkStart(armedVent); };
  CBZ.prisonCrawl = crawlVent;             // (the hole in your wall: systems/prisonwork.js)
  CBZ.prisonCrawlKit = { shaft: shaft, landAt: landAt, HEAD: HEAD, V: CRAWL_V };
  CBZ.prisonVentState = function () {
    return { crawling: CR.on, phase: CR.ph, from: CR.from && CR.from.name, to: CR.to && CR.to.name,
      work: VW.vent ? { vent: VW.vent.name, screws: +(VW.vent.screws || 0).toFixed(2), bent: +(VW.vent.bent || 0).toFixed(2), tool: VW.tool } : null };
  };

  /* ---- THE READER ANSWERS FOR THE DOOR -------------------------------------
     world/door.js already bolts a card reader with a status light beside the
     yard checkpoint — red locked, green open — the same lamp world/adminwing.js
     puts on its locks and entities/security.js now puts on a camera. So
     "Locked checkpoint - find a keycard or crawl through maintenance." was
     narrating a machine that was already speaking, at head height, on the
     slab you are stood against.

     What the panel genuinely LACKED was a refusal. A reader that never reacts
     is scenery; a reader that beats amber the moment you step onto it and
     clicks its solenoid once is a door telling you it saw you and said no.
     Red returns when you walk away. Cached on a key so a Lambert material is
     not rewritten every frame. ---- */
  let readerK = "", readerRung = false;
  function readerLamp(key, rate) {
    const d = CBZ.door, lamp = d && d.readerLight;
    if (!lamp) return;
    const lit = !rate || Math.sin((CBZ.now || 0) * rate) > 0;
    const k = key + (lit ? "1" : "0");
    if (readerK === k) return;
    readerK = k;
    if (key === "deny") {
      lamp.material.color.setHex(lit ? 0xffb347 : 0x7a4f18);
      lamp.material.emissive.setHex(lit ? 0xff7a1a : 0x2a1a06);
    } else {
      lamp.material.color.setHex(0xff3b3b);
      lamp.material.emissive.setHex(0xff0000);
    }
  }

  // Where a prompt HANGS: the face of the breaker cabinet (CBZ.breaker.x/z
  // is the stand spot in front of it, world/props.js), and on the grille or
  // the hatch itself. Cheap objects, built per frame only while a prompt is live.
  function breakerPoint() {
    const b = CBZ.breaker;
    if (b.face) return { x: b.face.x, y: b.face.y + 0.1, z: b.face.z };
    const box = b && b.box;
    if (box && box.position) return { x: box.position.x, y: box.position.y + 0.35, z: box.position.z };
    return { x: b.x, y: 2.0, z: b.z - 0.7 };
  }
  function ventPoint(v) {
    const m = v.mouth;
    if (m && m.kind === "wall") return { x: m.x + m.nx * 0.05, y: m.y, z: m.z + m.nz * 0.05 };
    if (m && m.kind === "floor") return { x: m.x, y: (m.y || 0) + 0.35, z: m.z };
    if (m) return { x: m.x, y: (m.y || 0) + 0.4, z: m.z };
    const g = v.grate;
    return { x: g ? g.x : v.x, y: (v.y || 0.1) + 0.55, z: g ? g.z : v.z };
  }

  function updateInteractions(dt) {
    /* THE ESCAPE IS A SCENARIO, NOT A MAP (2026-08-19).
       Everything below this line is the prison BREAKOUT: the keycard on the
       floor, the yard door's card reader, the breaker box you sabotage, the
       camera cones, the vents you crawl through. It had no mode gate at all —
       the gate was the WIN check at the bottom — so it ran in every mode, and
       modes/gungame.js plays a deathmatch on this exact geometry. Walk over a
       grate mid-match and the arena printed "Crouch [C] to enter vent / hatch"
       at you; stand on the breaker and it offered "Press [E] to Sabotage
       Power"; touch the keycard and setObjective rewrote your objective to
       "Cross the yard or scout tunnels for another way out." A vent that
       teleports you off the map is not a feature of a gun game.
       (The city was already living with the near-miss version of this — see
       doorVerbPrompt's guard, which exists because the compound shares the
       city's coordinate space near the origin. One gate at the top is what
       that comment wanted and could not have on its own.) */
    if (!CBZ.game || CBZ.game.mode !== "escape") return;

    // ---- keycard ----
    // THE FREE PICKUP IS GONE. Walking within 1.6 m of the desk used to hand
    // you the card, and the card was the whole main-gate route. The desk card
    // is now TAKEN, with your hands, while its officer is away and nobody is
    // looking (systems/escapeplan.js owns that beat, the bag->hasKey sync and
    // the other two ways to get a card). entities/keycard.js owns its idle.

    // ---- cigarette packs ---- migrated to systems/proptypes.js's "coin"
    // prop type (see entities/coins.js) — bob/spin + proximity pickup now
    // live in that def's onUpdate/onInteract, ticked by the registry's own
    // updater instead of here.

    // ---- door ----
    // the unit's sally port: 4 m of its inner door, or at its out door's
    // reader on the yard face (world/door.js publishes both faces)
    const door = CBZ.door;
    const ddx = player.pos.x, ddz = player.pos.z + 8;
    const oz = door.outer ? player.pos.z - door.outer.z : 99;
    const nearDoor = ddx * ddx + ddz * ddz < 16 || (door.outer && ddx * ddx + oz * oz < 2.6 * 2.6);
    if (!door.open) {
      // LAW 3: a door you shut yourself stays shut while you stand in the
      // radius that would otherwise re-open it. CBZ.prisonDoorLatched is the
      // shared registry above; the credential test below is untouched.
      if (nearDoor && g.hasKey && !cuffedNow() && !CBZ.prisonDoorLatched("prison-yard-door")) {
        CBZ.openDoor();
        // the card goes onto the reader's pad in a hand (the reader is what opens it)
        if (CBZ.verbs && CBZ.verbs.touch && door.padPos) {
          try { CBZ.verbs.touch(player, { point: door.padPos, normal: door.padN, kind: "card", key: "yard-reader" }); } catch (e) {}
        }
        readerK = ""; readerRung = false;
        CBZ.setObjective("");
      } else if (nearDoor && !cuffedNow()) {
        readerLamp("deny", 0.013);
        if (!readerRung) {
          readerRung = true;
          // The solenoid speaks from the reader's published hardware point: a
          // 50 dB click that is not even requested from across the yard.
          if (CBZ.worldSfx) {
            const rp = door.readerPos || { x: 2.6, y: 3.8, z: -7.5 };
            CBZ.worldSfx("switch", rp.x, rp.z, { y: rp.y, ref: 6, volume: 0.45, gap: 0.5 });
          }
        }
      } else {
        readerRung = false;
        readerLamp("lock", 0);
      }
    }
    // the pair swings, stops on a body, and lands (world/corridorkit.js hang)
    door.move(dt);

    // ---- breaker box power sabotage ----
    const breaker = CBZ.breaker;
    if (breaker) {
      if (breaker.sabotaged) {
        breaker.timer -= dt;
        if (breaker.timer <= 0) {
          breaker.sabotaged = false;
          breaker.light.material.color.setHex(0x39ff88);
          breaker.light.material.emissive.setHex(0x14c258);
          if (breaker.setOpen) breaker.setOpen(false);     // the screw on rounds shuts it
          if (CBZ.ceilingLamp) {
            CBZ.ceilingLamp.material.color.setHex(0xffe9a8);
            CBZ.ceilingLamp.material.emissive.setHex(0xffcf66);
          }
          // The lights coming back on IS "POWER RESTORED". The old `key` cue
          // was a lock opening, played for a breaker closing, from nowhere in
          // particular; the breaker is a fixed object across the yard, so the
          // contactor slams from ITS position and fades with distance.
          if (CBZ.worldSfx) CBZ.worldSfx("switch", breaker.x, breaker.z, { y: 1.6, ref: 7, volume: 0.6, gap: 0.5 });
        }
      } else {
        if (breaker.isOpen && breaker.isOpen()) breaker.setOpen(false);   // a run reset restores power, not the door
        const bdx = player.pos.x - breaker.x, bdz = player.pos.z - breaker.z;
        if (bdx * bdx + bdz * bdz < 1.8) {
          // "Sabotage", over the box. The box is the noun.
          const reach = CBZ.prisonPrompt("breaker", "@prisonSabotagePower", "Sabotage",
            { at: breakerPoint(), d2: bdx * bdx + bdz * bdz });
          if (reach && CBZ.keys && CBZ.keys["e"]) sabotagePower();
        }
      }
    }

    // ---- security cameras (detection & destruction) ----
    if (CBZ.cameras && !g.invuln) {
      for (const cam of CBZ.cameras) {
        const cdx = player.pos.x - cam.pos.x, cdz = player.pos.z - cam.pos.z;
        const dist = Math.hypot(cdx, cdz);

        if (cam.destroyed) continue;

        // Player punching/attacking near the camera to smash it. YOUR fist,
        // so the impact is CBZ.sfx (global — you are where the listener is);
        // the lens cracking is the same player-direct exception the pane in
        // city/buildings.js takes, at a third of the level because a 4 cm
        // lens is not a shop window. The camera then HANGS off its mount
        // (entities/security.js) — that is the receipt, not a popup.
        if (dist < 2.0 && CBZ.playerChar && CBZ.playerChar.punchT > 0) {
          cam.destroyed = true;
          CBZ.sfx("punch");
          CBZ.sfx("glass", { volume: 0.3 });
          continue;
        }

        if (!cam.active || cam.offline) continue;
        // the officer is staff: the lens watches inmates, it builds no case on him
        if (CBZ.game && CBZ.game.role === "cop") continue;

        // A LENS IS AN EYE. The 9 m reach is a lit-room figure; after
        // lights-out the cell-wing camera is staring into the same black the
        // guards are. Same hook the vision cone uses (systems/prisonnight.js),
        // so darkness is priced once for every sensor in the prison.
        // ...and the SECURITY LEVEL is the third term (systems/prisontiers.js):
        // a county farm runs tired analogue kit that has to be walked up to,
        // a segregation unit runs cameras that pick you up across the hall.
        const camTier = CBZ.prisonTier ? CBZ.prisonTier.knob("camReach") : 1;
        const camReach = 9.0 * camTier * (CBZ.sightScale ? CBZ.sightScale(cam, player.pos.x, player.pos.z) : 1);
        if (dist < camReach) {
          const yaw = cam.body.rotation.y;
          const targetAngle = Math.atan2(cdx, cdz);
          let diff = Math.abs(targetAngle - yaw);
          diff = (diff + Math.PI) % (Math.PI * 2) - Math.PI;
          diff = Math.abs(diff);

          /* THIS BLOCK OWNS THE GEOMETRY AND NOTHING ELSE. It used to also
             paint the lens — two files writing one material, which is how the
             dot ended up meaning "camera" instead of meaning "you". It now
             writes the two FACTS and entities/security.js paints them:

               diff < 0.32   dead centre of frame — it has you (red, heat)
               diff < 0.62   in frame, off centre — the sweep is closing (amber)

             The amber band is not a new sensor: it is the same cone, doubled,
             and it exists so the escalation has a rung you can act on. The
             deleted popup said "CAMERA DETECTING YOU!" at the instant heat
             started — by then the only useful information was already spent. */
          if (diff < 0.32) {
            // how fast a locked lens builds the case against you is also the
            // classification's business — same tier knob table, one lookup.
            CBZ.addHeat(dt * 38 * (CBZ.prisonTier ? CBZ.prisonTier.knob("camHeat") : 1));
            cam.seenT = 0.3;          // re-armed every frame; security.js decays it
          } else if (diff < 0.62) {
            cam.watchT = 0.3;
          }
        }
      }
    }

    // ---- vents: take the grille off, then crawl (see THE VENTS above) ----
    ventRunWatch();
    crawlTick(dt);
    if (CBZ.vents && !CBZ.crawling) {
      for (const vent of CBZ.vents) {
        const vd2 = ventD2(vent);
        if (vd2 >= VENT_REACH2 || !vent.dest) continue;
        // a welded culvert grate is the plan's prompt ("Cut"), not a crawl
        if (CBZ.escapePlan && !CBZ.escapePlan.ventOpen(vent)) continue;
        armedVent = vent;                       // what a pill tap acts on
        armedVentT = 0.25;
        if (vent.cover && !vent.cover.open) {
          // screwed on. The verb is what your hands can do to it.
          if (CBZ.prisonWork && CBZ.prisonWork.busy()) continue;
          const tool = ventTool();
          const reach = CBZ.prisonPrompt("vent", "@prisonVentWork", tool ? "Unscrew" : "Pry",
            { at: ventPoint(vent), d2: vd2 });
          if (reach && CBZ.keys && CBZ.keys["e"]) ventWorkStart(vent);
        } else {
          const floor = vent.mouth && vent.mouth.kind === "floor";
          const reach = CBZ.prisonPrompt("vent", "@prisonVentCrawl", floor ? "Climb in" : "Crawl",
            { at: ventPoint(vent), sub: "to " + vent.dest.name, d2: vd2 });
          if (reach && CBZ.keys && CBZ.keys["e"]) crawlVent(vent);
        }
      }
    }
    if (armedVentT > 0 && (armedVentT -= dt) <= 0) armedVent = null;

    // an officer has him by the arm (systems/prisonstory.js): no door is his to try, and going out of the gate is not getting out
    if (g.mode === "escape" && CBZ.prisonStory && CBZ.prisonStory.custody()) return;

    // ---- open / shut the door in front of you (every registered door, one implementation) ----
    doorVerbPrompt();

    // ---- win ---- (escape-mode only, and role-gated: only the ESCAPING role
    // wins by crossing the wire. A cop reaching the gate is just on shift —
    // capture.js:tryCapture uses the same g.role === "cop" predicate for the
    // other direction. Previously a cop, or even a city/survival run whose
    // coordinates drifted over the jail EXIT, triggered the inmate escape.)
    if (g.mode !== "escape") return;
    // A COP DOES NOT WIN BY WALKING OUT, and this used to say so in words on a
    // 10-second throttle. world/exit.js now refuses him with the gate itself:
    // the pad and the light shaft go RED under a cop inside 6 m and clear when
    // he steps off, which is the same red/amber/green the checkpoint reader,
    // the admin door plates and every camera lens already speak. Nothing to
    // print here any more — just no win.
    if (g.role === "cop") return;
    if (CBZ.crawling) return;            // a crawl finishes before the bore mouth counts
    // THE PLAN SIGNS OFF ON EVERY WIN (systems/escapeplan.js): a gate is won
    // only if nobody has you in sight in the port, the culvert mouth only if
    // the grate was actually cut. Reaching the point is no longer the route.
    const ex = player.pos.x - CBZ.EXIT.x, ez = player.pos.z - CBZ.EXIT.z;
    let routeWin = null;
    if (CBZ.altExitZones) {
      for (const zone of CBZ.altExitZones) {
        // a zone is a circle, or (over the wall) a test of where you stand
        if (zone.test) { if (zone.test(player.pos.x, player.pos.z)) { routeWin = zone; break; } continue; }
        const ax = player.pos.x - zone.x, az = player.pos.z - zone.z;
        if (ax * ax + az * az < zone.r * zone.r) { routeWin = zone; break; }
      }
    }
    const plan = CBZ.escapePlan;
    if (ex * ex + ez * ez < 9) {
      if (!plan || plan.mayWin("gate", "prison-exit")) breakOut("gate", "prison-exit");
    } else if (routeWin) {
      const kind = routeWin.kind || (routeWin.name === "culvert" ? "culvert" : "gate");
      if (!plan || plan.mayWin(kind, routeWin.name)) breakOut("route", routeWin.name);
    }
    // THE RUN IS WON AT THE OUTER WALL (world/prisonoutside.js): through its
    // checkpoint, on foot or in a car, or anywhere past it
    const O = CBZ.prisonOutside;
    if (O && O.ready() && O.isOut() && O.won(player.pos.x, player.pos.z)) getOut(O.reason());
  }
  // THROUGH THE WIRE IS NOT OUT. Every place the run used to be won (the
  // main port's win point, an alt port's, the culvert mouth, clear of the
  // wall) now puts you in the field between the wire and the outer
  // perimeter, a kilometre and more from its gate. Only a prison with no
  // outer perimeter built ends the run here, as it always did.
  function breakOut(reason, name) {
    const O = CBZ.prisonOutside;
    if (O && O.ready()) { O.breakout(name, reason); return; }
    getOut(reason);
  }
  // YOU ARE OUT, AND THE WORLD KEEPS GOING: the run out (systems/escapeend.js)
  // owns the ending and calls winGame itself after the fade.
  function getOut(reason) {
    if (CBZ.jailHost && CBZ.jailHost.on) { CBZ.jailHost.out(reason); return; }      // (the jail stands in a country: frontier/jail.js)
    if (CBZ.escapeEnd && CBZ.escapeEnd.outro(reason)) return;
    CBZ.winGame(reason === "gate" ? undefined : reason);
  }

  // ---- ratchet declarations (see CBZ.prisonPromptAudit) ----
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "breaker", act: "@prisonSabotagePower", was: "Press [E] to Sabotage Power", now: "Sabotage, over the box" },
    { id: "vent", act: "@prisonVentCrawl", was: "Press [E] to Crawl to … / Crouch [Shift] to enter vent", now: "Crawl / Climb in, over the open grille or hatch" },
    { id: "vent-work", act: "@prisonVentWork", was: "(none: the grille was a picture)", now: "Unscrew / Pry, over the screwed grille" },
    { id: "door", act: "@prisonDoorCloseNearest", was: "Press [E] to close your cell door", now: "Close, over the leaf" }
  );

  CBZ.updateInteractions = updateInteractions;
  CBZ.onUpdate(40, updateInteractions);
})();
