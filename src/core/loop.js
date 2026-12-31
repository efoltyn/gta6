/* ============================================================
   core/loop.js — the master frame loop. Sorts the registered
   updaters/always-runners by order and drives them each frame.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;
  // Return CBZ.UNHOOK from any onUpdate / onAlways callback to auto-remove it.
  if (CBZ.UNHOOK === undefined) CBZ.UNHOOK = Object.freeze ? Object.freeze({}) : {};

  // Sort once so update order is deterministic: by order, ties by registration
  // sequence (config.js) — the same result as the stable sort by order this
  // always was, because every list is appended in sequence order.
  const bySeq = (a, b) => (a.order - b.order) || ((a.seq || 0) - (b.seq || 0));
  let phoneStagFrame = 0;

  CBZ.updaters.sort(bySeq);
  CBZ.always.sort(bySeq);
  for (const u of CBZ.updaters) u._loadSorted = true;
  for (const a of CBZ.always) a._loadSorted = true;

  /* LATE PARSE-TIME WORK (core/prisonlazy.js). The prison is built when it is
     first needed, but its frame work must run exactly where it ran when it was
     registered during the page parse. frameListsAdd() takes that work and, at
     the top of the next frame (never mid-iteration), slots each entry into the
     load-sorted part of its list by (order, seq). Entries registered at run
     time were appended after the load sort and stay where they are, as they
     always did. */
  const pendingU = [], pendingA = [];
  CBZ.frameListsAdd = function (ups, alws) {
    for (let i = 0; i < (ups || []).length; i++) pendingU.push(ups[i]);
    for (let i = 0; i < (alws || []).length; i++) pendingA.push(alws[i]);
  };
  /* A RUN-TIME REGISTRATION THAT MEANS ITS ORDER. A plain CBZ.onUpdate after
     the load sort is appended and runs LAST, whatever order it names. The
     city's animals were that: wildlife.js wires its 47.1 tick when the world
     is stocked and dogs.js its 47.4 tick when the city is built, so both ran
     after every load-time pass that their comments say follows them
     (animal_body.js 47.42, the companion pose 47.45, the marine passes 47.15
     and 47.2x) and re-snapped a jumping animal to the ground after the jump
     had lifted it. This registers through CBZ.onUpdate (so profiling and
     priority wrappers still see the entry) and then slots it by (order, seq)
     at the top of the next frame, the same as the prison's late work. */
  CBZ.onUpdateSorted = function (order, fn) {
    CBZ.onUpdate(order, fn);
    const ups = CBZ.updaters, e = ups[ups.length - 1];
    if (!e || e.order !== order) return;
    ups.pop();
    pendingU.push(e);
  };
  // the same for the always list: a lens turned at 94 must be turned before 999.9 asks what stands in it
  CBZ.onAlwaysSorted = function (order, fn) {
    CBZ.onAlways(order, fn);
    const al = CBZ.always, e = al[al.length - 1];
    if (!e || e.order !== order) return;
    al.pop();
    pendingA.push(e);
  };
  function slotIn(list, add) {
    add.sort(bySeq);
    for (let i = 0; i < add.length; i++) {
      const e = add[i];
      let at = -1, lastSorted = -1;
      for (let j = 0; j < list.length; j++) {
        if (!list[j]._loadSorted) continue;
        if (bySeq(list[j], e) > 0) { at = j; break; }
        lastSorted = j;
      }
      if (at < 0) at = lastSorted + 1;
      e._loadSorted = true;
      list.splice(at, 0, e);
    }
    add.length = 0;
  }
  function settleFrameLists() {
    if (pendingU.length) slotIn(CBZ.updaters, pendingU);
    if (pendingA.length) slotIn(CBZ.always, pendingA);
  }

  let last = performance.now();
  const renderErrSeen = Object.create(null);   // (one log per distinct render error)
  let lastTimer = "";   // cache so the timer DOM only writes when it changes

  // HIT-STOP: brief near-freeze on impact for weight (the #1 juice trick).
  // SLOW-MO: a longer, gentler dilation used for execution/finisher moves.
  CBZ.hitstop = 0; CBZ.slowmo = 0;
  CBZ.doHitstop = function (s) { CBZ.hitstop = Math.max(CBZ.hitstop, s); };
  CBZ.doSlowmo = function (s) { CBZ.slowmo = Math.max(CBZ.slowmo, s); };

  // ---- FEEL-DT (the slow-motion-under-load fix) ---------------------------
  // The heavy WORLD sim uses one bounded delta (never a catch-up loop). The
  // former 0.05 ceiling made the entire jail run at 25% time at 5fps and split
  // it from the player/camera clock. A 0.10 ceiling remains stable without
  // multiplying callback work, while keeping world and feel motion aligned on
  // genuinely slow frames.
  //
  // The fix is NOT to sub-step the world (multiplying the 27ms sim by 4
  // would spiral the weak Mac). Instead we publish a SECOND, real-wall-clock
  // delta — CBZ.feelDt — clamped to a modest FEEL_MAX so only the present
  // path (player movement/gravity, camera follow, owned projectiles) can
  // catch up to real time. It is a single bounded value, NOT a loop, so it
  // adds zero spiral risk; FEEL_MAX caps tunnelling for the collider path.
  //
  // CONTRACT for consumers (physics.js player, camera.js, projectiles):
  //   const fdt = (CBZ.feelDt != null ? CBZ.feelDt : dt);
  // — i.e. read feelDt when present, else fall back to the passed dt. That
  // makes every consumer safe whether or not this code ran first, and makes
  // the whole feature reversible:
  //   • CBZ.feelMotion === false  → feelDt is set to the SAME clamped world
  //     dt, so consumers behave EXACTLY as today (graceful off).
  //   • this module not yet loaded → feelDt is undefined → consumers fall
  //     back to dt (exactly as today).
  // MP-SAFE: feelDt is a per-client LOCAL present value derived from this
  // client's own rAF. Nothing is networked as a timestep — every client
  // runs the same logic for its OWN avatar (authoritative), puppet interp
  // (networld INTERP_MS) is wall-clock and untouched. No net hook lives here.
  // The player path SUB-STEPS its own collision (physics.js feelSubsteps slices
  // each move to ≤0.35m and resolves every slice), so the cap no longer has to
  // stay tiny to avoid tunnelling — it only bounds worst-case present travel.
  // CITY gets the larger 0.12: at ~5fps the player/camera advance 0.12s of motion
  // per 0.2s wall-clock (60% real-time) instead of 50%, so the owner-reported
  // "ultra slow" wade is lighter. JAIL/SURVIVAL keep the ORIGINAL 0.10 verbatim so
  // those modes stay byte-identical (only the open-city path may change). OFF
  // (feelMotion===false) → feelDt = world dt = unchanged in every mode.
  const WORLD_MAX = 0.10;
  const FEEL_MAX_CITY = 0.12, FEEL_MAX_OTHER = 0.10;
  const SNAP_PERIODS = [1 / 60, 1 / 90, 1 / 120, 1 / 144];
  const SNAP_TOL = 0.0012;
  if (CBZ.feelMotion === undefined) CBZ.feelMotion = true;  // default ON;
                          // honour an owner-set value (don't clobber a toggle)

  function runUpdaters(ups, dt) {
    const pStagOn = (CBZ.deviceClass === "phone" || !!(CBZ.net && CBZ.net.active)) && g.mode === "city" && (!CBZ.CONFIG || CBZ.CONFIG.PHONE_AMBIENT_STAGGER !== false);
    const pVeh = pStagOn && !!(CBZ.player && (CBZ.player.driving || CBZ.player._aircraft));
    if (pStagOn) phoneStagFrame++;
    let _unhookAny = false;
    // (a thousand of them a frame: what is the same for all is asked once)
    const probe = CBZ.playLog?.profile, UNHOOK = CBZ.UNHOOK;
    for (let ui = 0, un = ups.length; ui < un; ui++) {
      const u = ups[ui];
      let udt = dt;
      if (pStagOn && u.third) {                       // (config.js CBZ.onThird)
        if ((u.third === 1 || pVeh) && ((ui + phoneStagFrame) % 3) !== 0) {
          u.bank = Math.min(0.15, u.bank + dt);
          continue;
        }
        if (u.bank) { udt = Math.min(0.15, dt + u.bank); u.bank = 0; }
      }
      const at = probe ? performance.now() : 0;
      try { if (u.fn(udt) === UNHOOK) { u._unhook = true; _unhookAny = true; } } catch (err) { CBZ.playLog?.error("update",err); console.error("[updater]", err); }
      if (probe) CBZ.playLog.cost(1, ui, u.order, performance.now()-at);
    }
    if (_unhookAny) {
      let w = 0;
      for (let r = 0; r < ups.length; r++) if (!ups[r]._unhook) ups[w++] = ups[r];
      ups.length = w;
    }
  }

  /* THE FIRST FRAME, IN PIECES. Everything in the city is called for the first
     time in one frame, some seven hundred updaters and what each of them builds
     then: 3.7 s in one piece on the Mac, twenty on a phone profile, the page dead
     to the browser meanwhile. While the loading card is up (systems/state.js
     CBZ.cardUp) that one pass is made in turns of a fifth of a second: the same
     calls in the same order with the same dt, nothing in between them and nothing
     drawn until the last one has had its turn. A run started without a card has
     its first frame whole, as ever. */
  const TURN_MS = 200;
  let first = null;                            // the pass under way: { n: its number, dt }
  let firsts = 0;
  // true when every entry of the list has been called in this pass
  function inTurn(list, until, dt) {
    let _unhookAny = false;
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (u._first === first.n) continue;
      if (performance.now() > until) {
        if (_unhookAny) { let w = 0; for (let r = 0; r < list.length; r++) if (!list[r]._unhook) list[w++] = list[r]; list.length = w; }
        return false;
      }
      u._first = first.n;
      try { if (u.fn(dt) === CBZ.UNHOOK) { u._unhook = true; _unhookAny = true; } } catch (err) { CBZ.playLog?.error("first",err); console.error("[first]", err); }
    }
    if (_unhookAny) { let w = 0; for (let r = 0; r < list.length; r++) if (!list[r]._unhook) list[w++] = list[r]; list.length = w; }
    return true;
  }

  /* HOW HARD THE STEP IS: CBZ.stepLoad(), for whoever has thinking to put off.
       0  the game's own step (all updaters, the draw not counted) is within its time
       1  it has been over STEP_MS for a second: think half as often about whoever is
          far, behind him or out of his sight
       2  and still over it a second and a half later: a third as often, and work that
          can wait (maps, ways, a look round where nobody stands) one after the other
     It falls back a step at a time, each after three seconds well within the time. What
     it is never for: drawing less, moving somebody in jerks or leaving him out, whoever
     is within 20 m, and the man who aims at him. A world on the fixed step always hears
     0: there every machine has to come to the same day. */
  const STEP_MS = 12, STEP_EASY = 9;
  let load = 0, stepAvg = 0, heavyT = 0, easyT = 0;
  function weigh(ms, dt) {
    if (!(dt > 0)) return;
    stepAvg += (Math.min(ms, 60) - stepAvg) * Math.min(1, dt / 0.5);      // (one long step, a house being built, is not a hard moment)
    if (stepAvg > STEP_MS) {
      easyT = 0; heavyT += dt;
      if (load < 2 && heavyT > (load ? 1.5 : 1)) { load++; heavyT = 0; }
    } else {
      heavyT = 0;
      if (stepAvg > STEP_EASY) easyT = 0;
      else if (load && (easyT += dt) > 3) { load--; easyT = 0; }
    }
  }
  CBZ.stepLoad = function () { return load; };

  /* WORK THAT COMES UP IN PLAY AND NEED NOT BE DONE IN ONE STEP: a tower's rooms when you
     come near it, a man's new coat, the map of a border that moved. Each was done where it
     came up, whole, and the picture stood for as long as it took: 80 to 550 ms on the Mac,
     three times that on a phone. Give it here as a generator that yields where a pause does
     no harm (config.js CBZ.steps), and it is taken up after the step, a few milliseconds
     each time, one job after the other.
       CBZ.inPieces(it, opts)   opts.name; opts.soon: before the others, for what is short and waited for (a
                                coat); opts.near: next, what he walks up to (a shop: it came after three
                                hundred far cars); opts.later: when no other waits (a far car's plainer
                                body), 2: after those too; among their like the first come first; opts.ms(): how long
                                it may take in this step, if it knows better (he stands at the
                                door); opts.gone(): nobody needs it any more (true for three
                                seconds of steps: it leaves the line, J.left). -> { done, value, finish() at once, drop() }
     A throw ends that job and no other. In the menu and on pause nothing is taken up. */
  const piecesQ = [];
  let pieceMax = 0, pieceWho = "", mostMade = 0, mostWho = "";
  function lineUp(J) { let at = piecesQ.length; while (at && piecesQ[at - 1].rank > J.rank) at--; piecesQ.splice(at, 0, J); }
  // A job can finish synchronously or be canceled while a higher-priority
  // builder is still running. Release its suspended generator and captured
  // body/mesh immediately, even if the caller keeps the result handle.
  function retirePiece(J) {
    J.done = true;
    J.it = J.ms = J.gone = null;
    if (piecesQ[0] === J) piecesQ.shift();
    else {
      const i = piecesQ.indexOf(J);
      if (i >= 0) piecesQ.splice(i, 1);
    }
  }
  /* WHAT NOBODY NEEDS ANY MORE. A phone that is always behind takes up less than comes in: after a quarter of an hour five hundred jobs
     stood in line, two hundred of them guns for people who had left the world meanwhile, and each held its man whole. Eight are asked a step. */
  let askAt = 0;
  function letGo() {
    for (let n = Math.min(8, piecesQ.length); n > 0 && piecesQ.length; n--) {
      const J = piecesQ[askAt = (askAt + 1) % piecesQ.length]; if (!J.gone || J.busy) continue;
      if (!J.gone()) { J.lost = 0; continue; }
      if (!J.lost) J.lost = waitedMs || 1; else if (waitedMs - J.lost > 3000) { const it = J.it; J.left = true; retirePiece(J); try { it.return(); } catch (e) { console.error("[piece " + J.name + "]", e); } }
    }
  }
  CBZ.inPieces = function (it, opts) {
    const J = { it: it, rank: !opts ? 2 : opts.soon ? 0 : opts.near ? 1 : 2 + (opts.later | 0), name: (opts && opts.name) || "", ms: opts && opts.ms, gone: opts && opts.gone, lost: 0, left: false, t: performance.now(), done: false, value: undefined, busy: false,
      // (CBZ.hurry: somebody waits for it now; what is only better done beforehand is left out, core/fxwarm.js readySteps)
      finish: function () { const was = CBZ.hurry; CBZ.hurry = true; try { while (!J.done && !J.busy) onePiece(J); } finally { CBZ.hurry = was; } return J.value; },
      drop: function () { if (!J.done) retirePiece(J); },
      // (as much of it as goes into `ms`, now: he who asks has the time) -> is it done?
      work: function (ms) { const t = performance.now(); while (!J.done && !J.busy && performance.now() - t < ms) onePiece(J); return J.done; },
      // (it has become pressing: it goes to the head of the line, and is given `ms` of a step; rank -1: before all that is pressing, he is at the door)
      first: function (ms, rank) { if (J.done) return; if (ms) J.ms = function () { return load > 1 ? Math.min(ms, 5) : ms; }; const r = rank || 0; if (J.rank > r) { const i = piecesQ.indexOf(J); J.rank = r; if (i > 0) { piecesQ.splice(i, 1); lineUp(J); } } } };
    lineUp(J);
    return J;
  };
  function wait() { const t = performance.now(); waitedMs += Math.min(33, Math.max(0, t - waitedAt)); waitedAt = t; }
  function onePiece(J) {
    const t = performance.now(), S = CBZ.held && CBZ.held.stats, made = S ? S.geometryBytes : 0;
    J.busy = true;
    try { const q = J.it.next(); if (q.done) { J.done = true; J.value = q.value; } }
    catch (err) { J.done = true; CBZ.playLog?.error("piece",err); console.error("[piece " + J.name + "]", err); }
    J.busy = false;
    if (J.done && J.it) retirePiece(J);
    const d = performance.now() - t; if (d > pieceMax) { pieceMax = d; pieceWho = J.name; }
    if (S && (J.made = (J.made || 0) + S.geometryBytes - made) > mostMade) { mostMade = J.made; mostWho = J.name; }
  }
  // the job that has made the most corners since this was last asked, and how many bytes of them (core/playlog.js)
  CBZ.piecesMade = function () { const r = { who: mostWho, bytes: mostMade }; mostWho = ""; mostMade = 0; return r; };
  /* HOW LONG SOMEBODY HAS WAITED FOR HIS PIECES. "Not there after a second: the rest of it now, whole" was asked of the clock on
     the wall. A second is sixty steps on a good machine and eight on one in trouble, so the slower the phone, the more was left
     to do and the sooner it was done in one step: a car round the corner 100 ms, whoever gets out of one 80. CBZ.waited(): ms
     as well, but a step counts for 33 of them at the most: who has waited a second has been worked at for thirty steps. */
  let waitedMs = 0, waitedAt = 0;
  CBZ.waited = function () { return waitedMs; };
  function pieces(frameStart, trail) {
    let traced = null;
    letGo();
    const t0 = performance.now();
    // Leave time for the draw after a busy multiplayer update. Let one
    // piece run even under sustained pressure so a long queue can drain.
    const busy = frameStart != null && !CBZ.cardUp && CBZ.net && CBZ.net.active && t0 - frameStart > 14;
    while (piecesQ.length) {
      const J = piecesQ[0];
      if (J.done) { piecesQ.shift(); continue; }
      // (behind the card nobody waits for the step: what is round him is made there, not in his first second)
      let ms = CBZ.cardUp ? 24 : J.ms ? J.ms() : load > 1 ? 1.5 : load ? 2.5 : 4;
      /* AND WHO HAS WAITED LONG IS GIVEN MORE. On a phone that is always behind, a millisecond and a half a step was less than
         what comes in: at a bank corner a hundred bodies, guns and shelves stood in line, the police behind them, and nobody
         came. From the first second to the fifth that the head of the line has stood there its share grows, to five more; what is only better done beforehand gets two more, from the tenth to the twentieth. */
      const age = (t0 - J.t) / 1000;
      ms += J.rank < 2 ? 5 * Math.max(0, Math.min(1, (age - 1) / 4)) : 2 * Math.max(0, Math.min(1, (age - 10) / 10));
      if (performance.now() - t0 >= ms) return;
      if (trail && traced !== J) {
        traced = J;
        trail.boundary(3, J.name, piecesQ.length, J.rank);
      }
      onePiece(J);
      if (busy && performance.now() - t0 >= 1) return;
    }
  }
  CBZ.piecesStats = function () { return { waiting: piecesQ.filter(function (J) { return !J.done; }).map(function (J) { return J.name; }), longest: Math.round(pieceMax * 10) / 10, who: pieceWho }; };
  CBZ.stepLoadStats = function () { return { load: load, ms: Math.round(stepAvg * 10) / 10 }; };

  /* HAS THE CARD ANYTHING IN HAND? CBZ.cardFree(): true from the beginning of a step until its picture is begun, if the card was
     through with everything it had been told when the step began. Whoever asks it for something back (its corners, a picture's
     bytes, buffers of another size) has the page stand until it is: that what he asked for was ready, his own fence says, was
     not enough, the answer still stood in line behind the last picture (getBufferSubData 126 ms, looks/tour/gc2, 24 Dec 2026).
     So he asks here first, and again in the next step if not. A phone that is behind all the time never is: whoever cannot do
     without says himself how long he waits. */
  let cardNo = 0, cardWant = -9, cardFence = null, cardFree = false;
  CBZ.cardFree = function () { cardWant = cardNo; return cardFree; };
  const cardGL = function () { const R = CBZ.renderer, gl = R && R.isWebGLRenderer && R.getContext && R.getContext(); return gl && gl.fenceSync && !gl.isContextLost() ? gl : null; };
  function cardLook() {
    cardNo++; cardFree = false; if (!cardFence) return;
    const gl = cardGL(), f = cardFence; cardFence = null; if (!gl) return;
    try { const s = gl.clientWaitSync(f, 0, 0); cardFree = s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED; gl.deleteSync(f); } catch (e) {}
  }
  function cardMark() {                        // (behind the picture)
    if (cardNo - cardWant > 2 || cardFence) return;
    const gl = cardGL(); if (gl) try { cardFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch (e) { cardFence = null; }
  }

  // A partial first update has nothing to present. Yield to the browser
  // between slices without blocking simulation on the loader's compositor.
  function nextBuildTurn() {
    if (document.hidden) schedule();
    else setTimeout(function () { loop(performance.now()); }, 0);
  }
  function loop(t, simOnly) {
    // Keep input, network connections and game objects intact. No GPU work
    // on an invalid context, and no simulation either, unless others are in it.
    const blind = CBZ.graphicsSuspended;
    if (blind && !peopled()) {
      last = t; cardFence = null; bridged = 0;
      if (!simOnly) schedule();
      return;
    }
    if (!simOnly) CBZ.playLog?.frame(t);
    let displayGap = 0;
    if (!simOnly && bridged) {
      bridged = 0;
      displayGap = Math.min(0.25, (Math.max(t, last) - beforeGap) / 1000);
      // rAF timestamps describe a display frame and can precede the timer
      // that just advanced the world. Present that state once, no second step.
      if (t - last < 6 && canBridge()) {
        cardLook();
        const start = performance.now();
        CBZ.sampleFPS(displayGap);
        draw();
        CBZ.frameWorkMs = performance.now() - start;
        schedule();
        return;
      }
      t = Math.max(t, last);
    }
    if (!simOnly) cardLook();
    if (pendingU.length || pendingA.length) settleFrameLists();
    /* LOOP HOLD (tools only — inert in play, undefined by default). While
       CBZ.loopHold is true the loop keeps scheduling itself but runs NOTHING:
       no updaters, no always-chain, no render. It exists for the storyboard
       problem: a tool that wants "the world at t+0s, t+5s, t+30s" needs to be
       the ONLY thing advancing time, driving it with CBZ.stepSim(dt) between
       shots — exactly how the tsunami timeline pages work. Stubbing
       requestAnimationFrame used to be the way to get this, but with
       ?cfg_RENDER_FRAMES=0 the pump is a timer (see schedule()), so a stub of
       rAF no longer stops anything. This flag stops the loop whatever pumps
       it. Flip it back off and live time resumes mid-run. */
    if (CBZ.loopHold || CBZ.cardWarming) { last = t; schedule(); return; }
    /* THE LAST WAIT BEHIND THE CARD (systems/state.js): everything stands, only programs
       are still with the driver. The day does not go on unseen meanwhile: the picture is
       drawn again as it is, until nothing in it is left out. */
    if (CBZ.cardUp === 2 && CBZ.cardStill) { last = t; const due = CBZ.programsTick ? CBZ.programsTick() : true;
      // (nor does he: but what is still to be MADE round him is, the rooms and the far country, before he sees it)
      wait(); if (piecesQ.length) pieces(); if (CBZ.farStand) CBZ.farStand.tick(0);
      if (due) draw();
      schedule(); return; }
    // how long this frame keeps the main thread (CBZ.frameWorkMs, set at the
    // foot). Against the time between frames it tells the pixel governor
    // (core/quality.js) whether the thread or the GPU is what a frame waits for.
    const work0 = performance.now();
    /* WHO OWNS THE CLOCK. Under the variable step, CBZ.now IS the rAF
       timestamp — unchanged, and right for a single player. Under the fixed
       step it is advanced one whole tick at a time down in the update block,
       so that every client's cooldowns and phases move by the same amount per
       tick instead of by however long that machine's last frame took. */
    const fixed = (CBZ.fixedStep && CBZ.fixedStep.on()) ? CBZ.fixedStep : null;
    if (!fixed) CBZ.now = t;
    let dt = (t - last) / 1000;
    let realDt = Math.max(0, dt); // untouched wall-clock delta (pre-clamp)
    last = t;
    // Snap smooth rAF deltas within ±1.2ms of common display refresh periods
    // (60/90/120/144Hz) to eliminate compositor timestamp micro-judder.
    let bestSnap = realDt, bestErr = SNAP_TOL;
    for (let i = 0; i < SNAP_PERIODS.length; i++) {
      const err = Math.abs(realDt - SNAP_PERIODS[i]);
      if (err < bestErr) { bestErr = err; bestSnap = SNAP_PERIODS[i]; }
    }
    realDt = bestSnap;
    dt = Math.min(realDt, WORLD_MAX); // bounded single-step world delta
    CBZ.wallDt = Math.min(realDt, 0.25);
    if (g.state === "playing") CBZ.droppedWorldTime = (CBZ.droppedWorldTime || 0) + Math.max(0, realDt - dt);

    if (!simOnly) CBZ.sampleFPS(displayGap || CBZ.wallDt);

    // time dilation: hit-stop wins, then slow-mo. Timers tick in real time.
    let scale = 1;
    // Effect duration is wall time. The old capped decrement stretched a 0.5s
    // finisher to ~2s at 5fps and could make jail appear stuck in slow motion.
    if (CBZ.hitstop > 0) { CBZ.hitstop = Math.max(0, CBZ.hitstop - realDt); scale = 0.06; }
    else if (CBZ.slowmo > 0) { CBZ.slowmo = Math.max(0, CBZ.slowmo - realDt); scale = 0.32; }
    dt *= scale;

    // FEEL-DT: a real-wall-clock delta for the present path. Clamp to its own
    // (larger) FEEL_MAX, then apply the SAME hit-stop/slow-mo scale as the
    // world so a blast still reads as weight on the player/camera too. When
    // the flag is off we publish the world's `dt` verbatim → today's behaviour.
    const FEEL_MAX = (g.mode === "city") ? FEEL_MAX_CITY : FEEL_MAX_OTHER;
    CBZ.feelDt = CBZ.feelMotion
      ? Math.min(realDt, FEEL_MAX) * scale
      : dt;

    // MATRIX-HOLD FRAME COUNTER: systems that provably left a subtree's world
    // matrices correct this frame (pedinstance's rig walk, vehicles' strided
    // far cars) stamp the subtree root with this value and core/matrixskip.js
    // skips recomposing it. Bumped here so a stamp is only ever good for ONE
    // frame — any system that stops stamping hands its subtrees straight back.
    CBZ._matrixOwnStamp = (CBZ._matrixOwnStamp || 0) + 1;
    if (CBZ.cardUp === 1 && g.state === "playing" && !(CBZ.fixedStep && CBZ.fixedStep.on())) {      // (1: up, and no frame seen yet)
      // (the people first, all of them, and nothing else: city/peds.js citySpawnWork)
      if (!first && CBZ.citySpawnWork && CBZ.citySpawnBusy && CBZ.citySpawnBusy()) { CBZ.citySpawnWork(TURN_MS); nextBuildTurn(); return; }
      if (!first) { first = { n: ++firsts, dt: dt }; g.elapsed += dt; }
      // (into a room, on a computer: in one go. Between two turns the page waits for the card's own picture, a fifth of a second when the graphics are busy, and there were fourteen)
      const until = CBZ.net && CBZ.net.active && CBZ.net.players.size && !CBZ.isMobileDevice ? Infinity : work0 + TURN_MS;
      if (!inTurn(CBZ.updaters, until, first.dt) || !inTurn(CBZ.always, until, first.dt)) {
        // No draw between pieces. Yield for input and packets without waiting
        // for the GPU to present a loading card before each piece on phones.
        nextBuildTurn();
        return;
      }
      first = null; CBZ.cardUp = 2;
      draw(); CBZ.frameWorkMs = performance.now() - work0; schedule();
      return;
    }
    if (CBZ.cardUp !== 1) first = null;        // (paused half way and the card gone: the next one begins its own)
    /* THE FIXED STEP (systems/fixedstep.js, survival only by default).

       Everything above measures TIME, which is right for one player on one
       machine and is the reason two machines can never run the same match: a
       phone at 47 fps and a laptop at 60 take different numbers of steps of
       different sizes through the same second, and their integrations drift
       apart within seconds of an identical seed. When the fixed step is on,
       the frame's real delta goes into an accumulator and whole 1/60 ticks
       come out — so tick N means the same world state everywhere.

       The variable path below is untouched and is still what the city and the
       prison run. FIXED_STEP_V1=false puts survival back on it too, live. */
    // updaters are wrapped so a single throw can NEVER freeze the loop
    const trail = !simOnly && CBZ.playLog?.tracing ? CBZ.playLog : null;
    trail?.boundary(1); // simulation
    const step0 = performance.now();
    if (g.state === "playing" && fixed) {
      const n = fixed.consume(realDt);
      const step = 1 / fixed.hz();
      const fdt = step * scale;
      for (let k = 0; k < n; k++) {
        if (k) CBZ._matrixOwnStamp++;      // each tick is its own frame to the skip cache
        g.elapsed += fdt;
        fixed.tick++;
        CBZ.survNetTick = fixed.tick;      // what a snapshot is stamped with
        /* THE CLOCK ADVANCES BY THE TICK, NOT BY THE WALL. CBZ.now was the rAF
           timestamp, so every cooldown and phase in the game moved by however
           long the last frame happened to take — the same drift the step itself
           was fixed to remove, one level down. It stays MONOTONIC (it advances
           from wherever it already was, never jumps back, so nothing holding a
           deadline sees time reverse); what is now identical between clients is
           the INCREMENT, which is what a deadline is measured in. */
        CBZ.now += step * 1000;
        runUpdaters(CBZ.updaters, fdt);
      }
      const ts0 = CBZ.fmtTime(g.elapsed);
      if (ts0 !== lastTimer) { CBZ.el.timer.textContent = ts0; lastTimer = ts0; }
    } else if (g.state === "playing") {
      g.elapsed += dt;
      runUpdaters(CBZ.updaters, dt);
      // write the timer only when the displayed string changes (once/second),
      // not every frame — a per-frame textContent write forces a layout.
      const ts = CBZ.fmtTime(g.elapsed);
      if (ts !== lastTimer) { CBZ.el.timer.textContent = ts; lastTimer = ts; }
    }

    const simEnd = performance.now();
    trail?.boundary(2); // always callbacks
    const alws = CBZ.always;
    let _alwUnhook = false; const probe = CBZ.playLog?.profile, UNHOOK = CBZ.UNHOOK;
    for (let ai = 0, an = alws.length; ai < an; ai++) {
      const at = probe ? performance.now() : 0;
      try { if (alws[ai].fn(dt) === UNHOOK) { alws[ai]._unhook = true; _alwUnhook = true; } } catch (err) { CBZ.playLog?.error("always",err); console.error("[always]", err); }
      if (probe) CBZ.playLog.cost(2, ai, alws[ai].order, performance.now()-at);
    }
    if (_alwUnhook) {
      let w = 0;
      for (let r = 0; r < alws.length; r++) if (!alws[r]._unhook) alws[w++] = alws[r];
      alws.length = w;
    }
    if (g.state !== "playing" || fixed) load = stepAvg = heavyT = easyT = 0;
    else weigh(performance.now() - step0, CBZ.wallDt);
    if (simOnly) return;
    if (blind) { schedule(); return; }
    wait();
    const alwaysEnd = performance.now();
    if (g.state === "playing" && piecesQ.length) pieces(work0, trail);

    /* ---- THE ONE DRAW, AND THE ONE WAY TO TURN IT OFF -------------------
       RENDER_FRAMES=false (?cfg_RENDER_FRAMES=0) runs the whole game with no
       draw call: same updater chain, same always chain, same clock, nothing
       handed to the rasterizer.

       WHY THIS EXISTS. Measured with tools/boot-trace.mjs, which beacons every
       boot checkpoint out through the browser process so a frozen main thread
       can still be watched: Gang City's CPU build is ~30 s and completes
       cleanly. What made the mode untestable headless is everything AFTER it —
       the first frames, where three.js compiles a program per material the
       first time it is drawn, across a 25 km scene, on a software rasterizer.
       Prison Escape builds in ~1 s and then draws steadily at ~3 fps on the
       same box, which is exactly why every gate aimed at that mode works and
       the Gang City ones time out. This switch removes the drawing from any
       tool that does not actually need pixels.

       WHO SHOULD USE IT: every headless gate that asserts on WORLD STATE —
       counts, records, positions, audits.
       WHO SHOULD NOT: anything that photographs the game. Those want frames
       and should pay for them — or call CBZ.renderFrame() to draw exactly
       one, which is the supported way to take a picture from a page booted
       with drawing off. */
    const drawAt = performance.now();
    trail?.boundary(4); // rendering
    draw();
    trail?.boundary(5); // draw returned
    CBZ.playLog?.timing(simEnd-step0, alwaysEnd-simEnd, drawAt-alwaysEnd, performance.now()-drawAt, piecesQ.length);
    if (CBZ.cardUp === 1 && g.state === "playing") CBZ.cardUp = 2;      // (a world on the fixed step: its first frame is whole)
    CBZ.frameWorkMs = performance.now() - work0;
    schedule();
  }
  // Offscreen feeds and scopes render directly. Only the player's view
  // refreshes the water mirror and, when needed, resolves light and focus.
  let mirrorFailed = false, cityView = false;
  function drawWorld() {
    if (CBZ.game?.mode === "city" && CBZ.game.state === "playing") {
      cityView = true;
      if (!mirrorFailed && CBZ.waterPlanar) {
        try { CBZ.waterPlanar.update(); }
        catch (err) { mirrorFailed = true; console.warn("[water mirror]", err); }
      }
      if (CBZ.cityOptics?.draw()) return;
    } else if (cityView && CBZ.game?.mode !== "city") {
      CBZ.cityOptics?.release();
      CBZ.waterPlanar?.dispose();
      cityView = false;
    } else if (cityView) CBZ.cityOptics?.rest();
    CBZ.renderer.render(CBZ.scene, CBZ.camera);
  }
  function draw() {
    const drawing = !CBZ.CONFIG || CBZ.CONFIG.RENDER_FRAMES !== false;
    // CBZ.drawHeld: a page drawn OVER this one owns the screen (city/
    // frontline.js's battle). Skip the draw but keep the rAF pump, so the
    // clock does not turn into the setTimeout spin RENDER_FRAMES=false gets.
    // A THROWING DRAW MUST NOT STOP THE CLOCK. The updaters above are each
    // wrapped; the draw was not, and schedule() comes after it, so one throw
    // inside render froze the game for good. Logged once per message.
    cardFree = false;
    if (drawing && !CBZ.drawHeld) {
      try { drawWorld(); CBZ.graphicsFirstFrame?.(); CBZ.captureNewsFrame?.(); }
      catch (err) {
        CBZ.playLog?.error("render",err);
        const m = String(err && err.message || err);
        if (!renderErrSeen[m]) { renderErrSeen[m] = true; console.error("[render] " + m + "\n" + (err && err.stack || "")); }
      }
    }
    cardMark();
  }

  /* ---- WHAT PUMPS THE LOOP, AND WHY IT IS NOT ALWAYS rAF ------------------
     MEASURED THE HARD WAY. The first version of the no-draw switch above kept
     `requestAnimationFrame(loop)` as the pump and the game stopped dead: the
     boot trace showed the build finishing in 27.5 s and then TWO loop passes
     in the next five minutes. requestAnimationFrame is not a timer — the
     browser schedules it against frame PRODUCTION, and a page that never
     draws anything gives the compositor no reason to produce a frame, so the
     callbacks simply stop arriving. Turning the renderer off had turned the
     clock off with it, which looks identical from the outside to the hang it
     was meant to cure.

     So the pump follows the drawing: rAF while there are frames (correct for
     players — vsync-aligned, throttled in background tabs), a timer when
     there are not. `performance.now()` is passed by hand because rAF supplies
     the timestamp and setTimeout does not; without it `t` is undefined and
     every dt in the engine becomes NaN. */
  // A busy compositor can withhold rAF for seconds while peer packets are
  // still arriving. Leave ONE display callback pending and run only bounded
  // simulation steps in the gap. Never issue another draw or count a timer
  // as a presented frame. One timer follows the last completed draw, with
  // no rearming per frame. Stop after a sustained freeze.
  // A/B via ?cfg_NET_STALL_TICKS=0.
  const BRIDGE_MS = 75;
  let bridgeTimer = null, bridgeDue = 0, bridged = 0, beforeGap = 0;
  function peopled() { const n = CBZ.net; return !!(n && n.active && n.players.size && g.mode === "city"); }
  function canBridge() {
    const out = document.hidden, C = CBZ.CONFIG || {};
    return (peopled() && g.state === "playing" || out && CBZ.net?.active && g.mode === "city" && (g.state === "playing" || g.state === "paused")) &&
      !CBZ.loopHold && !CBZ.drawHeld && !CBZ.cardUp &&
      !(CBZ.fixedStep && CBZ.fixedStep.on()) &&
      C.NET_STALL_TICKS !== false && (out || C.RENDER_FRAMES !== false && !CBZ.graphicsSuspended);
  }
  /* OUT OF SIGHT (another tab, another window). No display frames come, and a page's own
     timers fall to one a second; a worker's do not. In a room the others go on living in
     this world, so its beat keeps it going, without a picture, until the page is seen
     again. (A locked phone stops all of it: net/net.js "$away".) */
  let beat = null, turn = 0;
  const pace = () => !document.hidden ? BRIDGE_MS : peopled() ? 33 : 250;
  function later(ms) {
    if (document.hidden && beat === null) {
      beat = false;
      try {
        beat = new Worker(URL.createObjectURL(new Blob(["onmessage=function(e){setTimeout(postMessage,e.data[0],e.data[1])}"], { type: "text/javascript" })));
        beat.onmessage = function (e) { if (e.data === turn) bridge(); };
      } catch (e) { beat = false; }
    }
    if (document.hidden && beat) { beat.postMessage([ms, ++turn]); return bridgeTimer = -1; }
    return bridgeTimer = setTimeout(bridge, ms);
  }
  document.addEventListener("visibilitychange", function () {
    if (CBZ.net && CBZ.net.away) CBZ.net.away(document.hidden);
    if (!document.hidden) return;
    clearTimeout(bridgeTimer); bridged = 0;
    bridgeDue = performance.now(); later(0);
  });
  function bridge() {
    bridgeTimer = null;
    if (!bridgeDue || !canBridge()) return;
    const now = performance.now();
    if (now >= bridgeDue) {
      if (!bridged) beforeGap = last;
      bridged++;
      loop(now, true);
      if (bridged >= 32 && !document.hidden || !canBridge()) return;
      bridgeDue = Math.max(performance.now() + 4, now + pace());
    }
    later(Math.max(4, Math.ceil(bridgeDue - performance.now())));
  }
  function schedule() {
    if (!document.hidden) bridgeDue = 0;
    if (!CBZ.CONFIG || CBZ.CONFIG.RENDER_FRAMES !== false) {
      requestAnimationFrame(loop);
      if (canBridge()) {
        bridgeDue = performance.now() + BRIDGE_MS;
        if (bridgeTimer === null) later(BRIDGE_MS);
      }
      return;
    }
    setTimeout(function () { loop(performance.now()); }, 0);
  }

  // Draw exactly one frame, whatever RENDER_FRAMES says. The seam a probe or
  // a screenshot tool uses on a page that is otherwise not drawing.
  CBZ.renderFrame = function () {
    if (CBZ.graphicsSuspended) return;
    // A PHOTOGRAPH IS COMPLETE: the game's own frames leave out an object
    // whose program the driver is still linking (core/fxwarm.js, NEVER WAIT
    // FOR A LINK); a picture waits for it, as every frame used to.
    const r = CBZ.renderer, held = r.cbzDeferUnlinked;
    r.cbzDeferUnlinked = false;
    try { drawWorld(); return true; }
    catch (e) { console.error("[renderFrame]", e); return false; }
    finally { r.cbzDeferUnlinked = held; }
  };

  CBZ.startLoop = function () { last = performance.now(); schedule(); };

  // ---- HEADLESS SIM STEP (tools only — inert in normal play) --------------
  // Drives ONE update tick with a fixed dt and NO render: the whole updater +
  // always chain runs exactly like loop() (same order, same per-updater
  // try/catch so a throw surfaces as a console error without killing the
  // burst), but nothing touches the renderer. This is what lets the math
  // gate step thousands of sim ticks in seconds of CPU instead of waiting on
  // software-rasterized frames — update-path crashes surface at full speed.
  // CBZ.now advances synthetically so time-stamped systems (cooldowns,
  // phases) actually progress across a burst.
  CBZ.stepSim = function (dt) {
    dt = dt || 1 / 60;
    if (pendingU.length || pendingA.length) settleFrameLists();
    CBZ._matrixOwnStamp = (CBZ._matrixOwnStamp || 0) + 1;   // same contract as loop()
    CBZ.now = (CBZ.now || performance.now()) + dt * 1000;
    CBZ.wallDt = dt;
    let scale = 1;
    if (CBZ.hitstop > 0) { CBZ.hitstop = Math.max(0, CBZ.hitstop - dt); scale = 0.06; }
    else if (CBZ.slowmo > 0) { CBZ.slowmo = Math.max(0, CBZ.slowmo - dt); scale = 0.32; }
    const sdt = Math.min(dt, WORLD_MAX) * scale;
    CBZ.feelDt = CBZ.feelMotion ? Math.min(dt, (g.mode === "city") ? FEEL_MAX_CITY : FEEL_MAX_OTHER) * scale : sdt;
    const step0 = performance.now();
    if (g.state === "playing") {
      g.elapsed += sdt;
      if (CBZ.fixedStep) { CBZ.fixedStep.tick++; CBZ.survNetTick = CBZ.fixedStep.tick; }
      runUpdaters(CBZ.updaters, sdt);
    }
    for (const a of CBZ.always) {
      try { a.fn(sdt); } catch (err) { CBZ.playLog?.error("always",err); console.error("[always]", err); }
    }
    if (g.state === "playing" && !(CBZ.fixedStep && CBZ.fixedStep.on())) weigh(performance.now() - step0, dt);      // (who measures the game step by step measures it as it is played)
    wait();
    if (g.state === "playing" && piecesQ.length) pieces();
  };
})();
