"use strict";
/* src/battle/loop.js — NPC War: FRAME: the core loop.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

const LONGF = [], WORK = { sim: 0, body: 0, cut: 0, roll: 0 };
/* THE CURTAIN. The first frames of a battle are the longest it will ever draw:
   every shader on the field compiles, the first men get their bodies, and a ride
   runs the battle on to first contact. Watched, that was one frame of 5.5 s and
   one of 1.5 (a capture, 2026-12-22). So the battle is held and the picture
   covered until all of it is done and three frames in a row have come out at a
   steady pace (never longer than twelve seconds). ?curtain=0 leaves it off; a tool
   that cranks the clock by hand (__battle.advance) lifts it at once. */
const CURTAIN = { on: false, el: null, t0: 0, n: 0, ok: 0, last: 0, ms: 0 };
function curtainDown() {
  if (Q.get("curtain") === "0" || !document.body) return;
  CURTAIN.on = true; CURTAIN.t0 = performance.now(); CURTAIN.n = CURTAIN.ok = 0; CURTAIN.last = CURTAIN.t0;
  curtainStill();
  CURTAIN.el.className = "";
}
/* ON A PICTURE, NOT ON BLACK. Four or five seconds of black with two words on it
   is where a viewer leaves (filmed 2026-12-22). The place he is about to be in,
   from the game itself, drifting slowly in; a map with no still of its own yet
   gets its sky over its ground. A page opened straight into a battle (?auto=1)
   shows it from the first moment, over the loading too. */
const STILLS = { dunes: 1, city: 1 }, STILL_SKY = { snow: ["#7d95b2", "#dfe6ec", "#e6eaee"], grass: ["#2f63a3", "#bcd0dc", "#6f7d4a"], forest: ["#5d7f9c", "#b9c7bf", "#3b3a28"], water: ["#1b4c80", "#9dc0d4", "#1f5a72"], arena: ["#46586c", "#b4ac96", "#8d8872"] };
function curtainStill() {
  if (CURTAIN.el || !document.body) return;
  const e = CURTAIN.el = document.createElement("div"), sky = STILL_SKY[SET.map] || ["#4a78ad", "#dccdb0", "#c2b190"];
  e.id = "warCurtain";
  const p = document.createElement("i"), t = document.createElement("b");
  p.style.background = (STILLS[SET.map] ? "url(../src/battle/stills/" + SET.map + ".jpg?v=2) center/cover no-repeat, " : "") +
    "linear-gradient(" + sky[0] + " 0%, " + sky[1] + " 52%, " + sky[2] + " 53%, " + sky[2] + " 100%)";
  t.textContent = "MOVING UP";
  e.appendChild(p); e.appendChild(t);
  document.body.appendChild(e);
}
if (Q.get("auto") === "1" && /^ride/.test(SET.cam || "") && Q.get("curtain") !== "0" && document.body) curtainStill();
/* The stand-ins leave the stage. Any that is not by now a man on the field goes, whether it is
   still parked or was thrown away meanwhile (a man thrown away stayed, 60 m up in the sky). */
function standOff() {
  if (CURTAIN.show) for (const m of CURTAIN.show) if (m.group.parent && men.indexOf(m) < 0) m.group.parent.remove(m.group);
}
function curtainUp() {
  if (!CURTAIN.on) return;
  standOff(); CURTAIN.show = null;
  CURTAIN.on = false; CURTAIN.ms = Math.round(performance.now() - CURTAIN.t0);
  if (CURTAIN.el) CURTAIN.el.className = "up";
}
function curtainStep(wall) {
  CURTAIN.n++;
  const f = wall - CURTAIN.last; CURTAIN.last = wall;
  // what the first seconds of play used to be interrupted for: the men past the first ranks built, the
  // wounds' own shaders, the coats grown
  let more = false;
  if (MASS.on && MASS.ahead && !MASS.pending.length && !MASS.aheadDone && wall - CURTAIN.t0 < 4000) { MASS.ahead(60); more = !MASS.aheadDone && MASS.total <= MASS.caps.full && !(AIR && AIR.on) && MASS.park.size < MASS.caps.full; }
  if (!more && !spawnQueue.length) {
    if (!CURTAIN.show && MASS.on && MASS.standIns) { CURTAIN.show = MASS.standIns(); more = CURTAIN.show.length > 0; }   // (drawn once clean, then in what a wound needs)
    if (!more && CBZ.bodyGore && CBZ.bodyGore.warm) { try { more = CBZ.bodyGore.warm(CURTAIN.show); } catch (e) { if (PROBE) console.error("[gore] warm " + e); } }
    if (!more && CURTAIN.show && CURTAIN.show.length) { standOff(); CURTAIN.show = []; more = true; }
  }
  const busy = more || spawnQueue.length || RIDE.skip || (SET.cam && !urlLensDone) || (MASS.on && MASS.pending.length && CURTAIN.n < 60);
  CURTAIN.ok = !busy && f < 70 ? CURTAIN.ok + 1 : 0;
  if (CURTAIN.ok >= 3 || wall - CURTAIN.t0 > (CURTAIN.max || 12000)) curtainUp();
}
/* THE BATTLE RUN ON BEHIND A DARK PICTURE: the same steps, nothing drawn and
   nothing heard, until stop() says so, for at most maxSim seconds of battle and
   maxMs of this frame. Returns true when it was stopped. (camera/ride.js) */
function warRoll(maxSim, maxMs, stop) {
  const t0 = performance.now();
  MASS.mute = true;
  let done = 0, hit = false;
  while (done < maxSim && !over && performance.now() - t0 < maxMs) {
    simT += 1 / 30; CBZ.now += 1000 / 30; done += 1 / 30;
    simSubStep(1 / 30);
    if (stop()) { hit = true; break; }
  }
  MASS.mute = false;
  WORK.roll += performance.now() - t0;
  warRoll.done = done;
  return hit;
}
/* ============================================================ FRAME */
let winCheckT = 0, lastWall = 0, whoT = 0;
/* THE PROBE'S CLOCK. The sim below reads performance.now() on purpose — the
   speed dial is a promise about REAL seconds and a render-time clock cannot
   keep it. That also means a headless tool cannot advance this battle by a
   stated amount: it can only wait, at whatever rate a software rasteriser
   manages, which is how a two-minute war becomes a two-hour probe and why in
   practice nobody photographed one. `injectDt` is the seam — set it and the
   next frame consumes exactly that many seconds instead of asking the wall.
   Read once and cleared, so a missed frame can never silently double a step.
   Driven only by __battle.advance(); play never touches it. */
let injectDt = 0;
let stepPulse = 0;             // one hand-cranked frame, from the `.` key
function frame(dt) {
  if (!started) return;
  // THE SIM CLOCK IS WALL TIME, NOT RENDER TIME. microboot clamps its dt
  // for animation stability, so on a struggling machine the battle would
  // quietly run at a fraction of the dial. The dial is a promise: SPEED 1
  // is one real second per second, and the sub-steps below keep the
  // integration solid however long the frame took.
  const wall = performance.now();
  let realDt = lastWall ? Math.min(0.25, (wall - lastWall) / 1000) : dt;
  /* EVERY LONG FRAME, AND WHAT IT WAS DOING. `ms` is the whole frame; sim, body
     (rigs built), cut (settling the bodies after the lens jumped) and roll (a
     ride's cut forward) are this page's own share of it; what is left over is
     the draw, a shader compiling, or the browser. __battle.bodies().long */
  if (lastWall && wall - lastWall > 90 && LONGF.length < 80) LONGF.push({ t: Math.round(simT * 10) / 10, ms: Math.round(wall - lastWall), sim: Math.round(WORK.sim), body: Math.round(WORK.body), cut: Math.round(WORK.cut), roll: Math.round(WORK.roll) });
  WORK.sim = WORK.body = WORK.cut = WORK.roll = 0;
  if (lastWall && MASS.on && !CURTAIN.on && !RIDE.skip && !(injectDt > 0)) MASS.govern(wall - lastWall);
  lastWall = wall;
  if (injectDt > 0) { realDt = injectDt; injectDt = 0; curtainUp(); }   // the probe's clock
  if (CURTAIN.on) { curtainStep(wall); realDt = 0; }

  dt = realDt;                      // gait, camera and timers follow the same clock
  if (!firstFrameAt) firstFrameAt = Math.round(performance.now());
  dbgWall += realDt; dbgN++;
  fxBudget = 0;
  drainSpawns();

  // keys: the clock and the cameras
  const IN = CBZ.micro.input;
  if (IN) {
    // in a body Space is yours (jump, brake, climb); P pauses there
    if (IN.pressed(YOU.m ? "KeyP" : "Space")) setSpeed(speed === 0 ? lastSpeed : 0);
    if (IN.pressed("Digit1")) setSpeed(1);
    if (IN.pressed("Digit2")) setSpeed(2);
    if (IN.pressed("Digit3")) setSpeed(4);
    if (IN.pressed("Digit4")) setSpeed(8);
    if (IN.pressed("Digit5")) setSpeed(0.25);
    // G: take a rifle / hand it back (the rifle button)
    if (IN.pressed("KeyG")) toggleRifle();
  }
  if (IN && cam.mode !== "you") {
    // F rides the front rank; pressing it again crosses to the other army
    if (IN.pressed("KeyF")) {
      setCamMode("follow", cam.mode === "follow" && cam.followTeam === "red" ? "blue" : "red");
    }
    // T rides one unit (a tank, a plane, a hero); T again / Shift+T walks the roster; Y is its eyes
    if (IN.pressed("KeyT")) {
      if (cam.mode === "lock" || cam.mode === "fp") lockStep(IN.keys.ShiftLeft || IN.keys.ShiftRight ? -1 : 1);
      else setCamMode("lock");
    }
    if (IN.pressed("KeyY")) setCamMode(cam.mode === "fp" ? "lock" : "fp");
    // R: one soldier's eyes for the whole war (camera/ride.js); again, a man of the other side
    if (IN.pressed("KeyR")) RIDE.start(RIDE.on ? (RIDE.team === "red" ? "blue" : "red") : null);
    if (IN.pressed("KeyC")) setCamMode(cam.mode === "auto" ? "free" : "auto");
    /* THE TEST BED'S OWN KEYS. V locks the lens on one animal, [ and ] walk
       the roster, U drops it under the swell and B sits it on the waterline.
       Each is a toggle back to FREE, so the same finger that took the shot
       gives the camera back. */
    if (IN.pressed("KeyV")) setCamMode(cam.mode === "study" ? "free" : "study");
    if (IN.pressed("KeyU")) setCamMode(cam.mode === "under" ? "free" : "under");
    if (IN.pressed("KeyB")) setCamMode(cam.mode === "surface" ? "free" : "surface");
    if (IN.pressed("BracketLeft")) { studyPick(-1); if (cam.mode === "free") setCamMode("study"); }
    if (IN.pressed("BracketRight")) { studyPick(1); if (cam.mode === "free") setCamMode("study"); }
    /* THE FRAME STEP. A quarter-speed clock is still a clock; "does the tail
       cross the centre line before the jaw opens" is a question you can only
       answer by stopping and nudging. `.` pauses if it has to and then hands
       the next frame exactly one thirtieth of a second — the same injected-dt
       seam the headless probe uses, so a person and a tool step this battle
       through the identical code path. */
    if (IN.pressed("Period")) { if (speed !== 0) setSpeed(0); stepPulse = 1 / 30; }
  }

  // ---- SIM at the dialled speed, sub-stepped so 8x stays solid. The
  // sub-step cap means a machine that cannot COMPUTE eight seconds per
  // second degrades to what it can.
  let simDt = realDt * speed;
  if (stepPulse > 0) { simDt = stepPulse; stepPulse = 0; }   // one frame, by hand
  const simBefore = simT;
  if (simDt > 0) {
    const sub = Math.min(8, Math.max(1, Math.ceil(simDt / 0.055)));
    const sdt = Math.min(0.055, simDt / sub);
    const w0 = performance.now();
    for (let s = 0; s < sub; s++) {
      simT += sdt;
      CBZ.now += sdt * 1000;             // combat_iq's clocks follow the dial
      simSubStep(sdt);                    // the sim itself (src/battle/tick.js)
    }
    WORK.sim += performance.now() - w0;
  }

  /* THE SOLVER'S OWN VERDICT, ONCE A FRAME. It has to sweep where the
     bodies ARE — a residual read off the pre-push grid silently
     under-reports and would have exonerated the pass. Once per FRAME
     rather than per sub-step, and never during a benchmark: the benchmark
     exists to report what this machine can really carry, and an audit that
     only runs while you are measuring is an audit that changes the answer. */
  if (PROBE && !bench && simDt > 0) { rebuildFine(); sepResid = sepResidual(); }

  // ---- render-side work at real time: gait, aim pose, camera ----
  // the retired bodies sink out on WALL time on purpose: they are no longer
  // part of the battle, and a paused page should still finish tidying up.
  if (sinking.length) stepSinking(realDt);
  /* THE SEA IS SCENERY AND MOVES ON THE SIM CLOCK. On the sim clock, because
     the swell is what the bodies float on and a paused battle with a heaving
     ocean under it is the page arguing with itself — the same argument the
     corpse solver settled. Once per FRAME, never per sub-step: 4 225 vertices
     times three sines is a real number and the swell does not need eight of
     them a frame to look like water. */
  if (SEA.on) seaStep(simT - simBefore);
  animFrame(dt, realDt);               // the rigs follow the sim (src/battle/tick.js)
  stepKill(realDt);                     // ...on WALL time: see THE KILL CAM
  stepCamera(dt);
  const wc = performance.now();
  if (CBZ.battleWoods) CBZ.battleWoods.lod(dt);
  if (MASS.on) MASS.lensMoved();        // a cut: the men in the new frame have their bodies before it is drawn
  WORK.cut += performance.now() - wc; WORK.body += MASS.lastBuild || 0; MASS.lastBuild = 0;
  if (SEA.on) seaUnderwater();          // after the camera moved, before the draw
  stepRes(dt);

  if (bench && !bench.done) stepBench(dt);
  if (bannerT > 0 && (bannerT -= dt) <= 0) el("banner").classList.remove("on");

  // ---- chrome ----
  // the lens card at 10 Hz: a magazine draining and a reload filling are
  // the two things on it that MOVE
  whoT -= dt;
  if (whoT <= 0) { whoT = 0.1; if (started) stepWho(); }
  if (ctlIdleAt && performance.now() > ctlIdleAt) { ctlIdleAt = 0; el("ctl").classList.add("idle"); const lb = document.getElementById("lockBar"); if (lb) lb.classList.add("idle"); }
  if (over) endToll(dt);
  winCheckT -= dt;
  if (winCheckT <= 0 && !over && !bench && spawnQueue.length === 0) {
    winCheckT = 0.5;
    // inFight: the living, or 0 once a broken army has had nobody fighting
    // for BREAK_GRACE seconds (MORALE) — a rout ends a war, not only a wipe
    const ar = inFight("red"), ab = inFight("blue");
    if (ar === 0 || ab === 0) endWar(ar > 0 ? "red" : ab > 0 ? "blue" : null);
    /* TWO HELD LINES ARE NOT A BATTLE. When both sides hold and nobody has
       fired for twenty seconds, the side the General is not commanding
       goes forward. */
    else if (ORDER.red === "hold" && ORDER.blue === "hold") {
      const last = shotsRing.length ? shotsRing[shotsRing.length - 1].t : 0;
      if (simT - last > 20) ORDER[SET.redN >= SET.blueN ? "red" : "blue"] = "advance";
    }
  }
}
