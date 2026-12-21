#!/usr/bin/env node
/* tools/disaster-check.mjs — THE ORACLE for Natural Disaster Survival.

   One question, asked the same way every time: does the disaster island boot,
   stand up a match, run EVERY disaster in its roster, and never throw? The
   whole App Store wave is gated on this — the slice page, the bundle, the
   fixed-step sim — so it has to be honest about a page it has never seen
   before and cheap enough to run in a minimizer loop.

     node tools/disaster-check.mjs                      # index.html (baseline)
     node tools/disaster-check.mjs --url disaster.html  # the slice page
     node tools/disaster-check.mjs --quick              # skip the roster sweep
     node tools/disaster-check.mjs --only volcano,quake # sweep just these defs
     node tools/disaster-check.mjs --json

   THREE THINGS IT ASSERTS, and they are different in kind:

   1. THE MATCH STANDS UP. Playable survival state, an arena with real ground
      under the spawn, a bot field, a live player, a running director.
   2. EVERY DISASTER RUNS. `CBZ.disasters.force(id)` for all eleven, each
      driven through warn → active → over, asserting it reached ACTIVE and
      that nothing threw. This is the assertion that makes the minimizer safe:
      a page missing world/volcanofx.js does not merely look worse, it fails
      here.
   3. THE FEATURES ARE STILL THERE. A census of the named systems this game
      is made of (wildlife, water, weather, trauma, killfeed, touch, gore,
      facades…). Dropping a script that no disaster happens to touch in 20
      seconds is exactly how a slice silently loses the sea life; the census
      is what stops it.

   MEASURED, never asserted (SwiftShader is not a phone — compare runs, don't
   quote one): requests, JS bytes, ms to playable, heap, scene objects. */
import { launch } from "./lib/cdp.mjs";

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const has = (f) => argv.includes(f);

const URL_REL = arg("--url", "index.html");
const SEED = arg("--seed", "90210");
const BOTS = arg("--bots", "");          // fewer bots = a faster minimizer loop
const QUICK = has("--quick");
/* --fast: still every disaster, but only into the first seconds of its active
   phase instead of all the way through it. warn() and the opening of active()
   are where a def touches everything it owns, so this keeps the assertion that
   makes the minimizer safe while costing a quarter of the ticks. */
const FAST = has("--fast");
const HOLD = FAST ? 240 : 5400;
/* PATIENCE. A page that is going to boot boots; a page the minimizer just
   broke hangs, and waiting five minutes for each of those is most of what a
   search costs. The bulk passes (--quick / --fast) get a short fuse; a plain
   run keeps the long one, because a cold first boot of index.html on a busy
   machine legitimately takes a while. */
const PATIENCE = (QUICK || FAST) ? { engine: 60000, play: 100000 } : { engine: 150000, play: 300000 };
const JSON_OUT = has("--json");
/* --only tornado[,quake]: sweep just these disasters (a builder checking the
   one def they changed on the real island, without the other ten minutes). */
const ONLY = arg("--only", "") ? arg("--only", "").split(",") : null;
// --mag 3: build the forced disaster at this size instead of the seeded roll
const MAG = arg("--mag", "");
const say = (m) => { if (!JSON_OUT) console.log(m); };

/* THE CENSUS. Every row is a system this game is actually made of, named by
   the symbol its file publishes. `soft` rows are reported but never fail the
   run — they are the ones a legitimately smaller page may drop. */
const CENSUS = [
  ["three", "window.THREE && THREE.REVISION"],
  /* seed.js was silently dropped by the 21cd9bd minimizer and nothing noticed
     for six days — the crowd ran on bare Math.random and ?seed=N was a no-op.
     This is the census row that commit forgot to write. */
  ["seed", "CBZ.seedStream && CBZ.hash01 && CBZ.WORLD_SEED != null"],
  ["arena", "CBZ.buildDisasterArena"],
  ["director", "CBZ.disasters && CBZ.disasters.force"],
  ["water", "CBZ.survSeaHeightAt && CBZ.waterSurgeSet"],
  ["swim", "CBZ.citySwimming"],
  ["weather", "CBZ.weatherDrive"],
  ["wildlife", "CBZ.cityWildlifeStock"],
  ["marine", "CBZ.WILDLIFE_SPECIES"],
  ["fx", "CBZ.fx && CBZ.fx.blast"],
  ["gore", "CBZ.gore"],
  ["trauma", "CBZ.trauma && CBZ.trauma.deathGore"],
  ["killfeed", "CBZ.cityLogDeath"],
  ["tornado", "CBZ.tornado && CBZ.tornado.spawn"],
  ["volcano", "CBZ.volcanoFx"],
  ["quake", "CBZ.quake"],
  ["shaft", "CBZ.groundShaft"],
  ["lightning", "CBZ.lightningStrike"],
  ["structure", "CBZ.structure"],
  ["detonate", "CBZ.detonate"],
  ["character", "CBZ.playerChar && CBZ.playerChar.group"],
  ["bots", "CBZ.spawnSurvivorBots"],
  /* THE ROWS BELOW ARE THE ONES THE SEARCH TAUGHT US TO WRITE PROPERLY.

     Every one of these used to name something that survived without its file:
     `stepSim` is published by core/loop.js, not by systems/physics.js, so the
     search dropped the collision system and this row still passed. `#survBars`
     is in the HTML whether or not systems/survivalhud.js is loaded. A census
     row has to name what the FILE publishes, or it is not a census row — it is
     a coincidence. */
  ["physics", "CBZ.collide && CBZ.queryCollidersNear"],
  ["traverse", "CBZ.characterTraversal"],
  /* THE CAPABILITY BUS. Without systems/modecaps.js every consumer falls back
     to `mode === "city"`, so on this island nobody vaults and a blast reaches
     nobody — a silent loss of two systems the mode was explicitly given. */
  ["modecaps", "CBZ.modeHas && CBZ.modeHas('traverse')"],
  ["ragdoll", "CBZ.body && CBZ.body.hit"],
  ["camera", "CBZ.cam"],
  ["touch", "CBZ.touchAudit"],
  ["audio", "CBZ.sfx || CBZ.audio || CBZ.playSound"],
  ["hud", "CBZ.survHud"],
  ["bootmeter", "CBZ.bootStep && CBZ.bootMeter"],
  /* The settings panel injects its own button next to Resume — it publishes no
     symbol until it is opened, so the BUTTON is what proves the file ran. */
  ["settings", "document.getElementById('settingsOpenBtn')"],
  ["map", "CBZ.fullMap"],
  ["prio", "CBZ.PRIO"],
  ["batch", "CBZ.batchStaticUnder"],
  ["quality", "CBZ.onQualityChange || CBZ.qualityAuto"],
  ["fixedstep", "CBZ.fixedStep && CBZ.fixedStep.on"],
  ["survnet", "CBZ.survNet && CBZ.survNet.snapshot"],
  ["glguard", "CBZ.glContextAudit"],
  ["interact", "CBZ._prisonPromptSites && CBZ._prisonPromptSites.length"],
  ["facades", "CBZ.dressFacade"],
  /* NINE GRAMMARS, NOT JUST THE KIT. SURV_FACADES is on by default — this
     island is the facade kit's showroom — and the kit with no styles
     registered dresses nothing at all. */
  ["facadeStyles", "CBZ.facadeStyles && CBZ.facadeStyles() >= 9"],
  ["spectate", "CBZ.spectate || CBZ.clearSpectate"],
];

const ROSTER_ALL = ["quake", "storm", "flashflood", "flood", "wildfire", "tornado",
  "hurricane", "blizzard", "meteor", "sinkhole", "volcano"];
// --only flashflood,quake : run just these through the sweep (a builder's loop)
const ROSTER = ONLY ? ROSTER_ALL.filter((id) => ONLY.includes(id)) : ROSTER_ALL;

const report = { url: URL_REL, ok: false, fails: [], measures: {}, errors: [], census: {} };
const fail = (m) => { report.fails.push(m); };

// the Mac's own GPU where there is one: the storms are marched volumes, and
// software GL takes minutes a frame over them (--gpu swiftshader to force it)
const rig = await launch({ rafBudget: 1600, gpu: arg("--gpu", process.platform === "darwin" ? "real" : "") });
try {
  const t0 = Date.now();
  await rig.open(URL_REL, `seed=${SEED}` + (BOTS ? `&surv_bots=${BOTS}` : ""));

  if (!await rig.wait("window.CBZ && CBZ.game", PATIENCE.engine)) {
    fail("page never published window.CBZ"); throw new Error("no engine");
  }
  report.measures.msToEngine = Date.now() - t0;
  if (BOTS) await rig.evl(`CBZ.SURV_BOTS = ${+BOTS}`);

  const playing = await rig.wait(`(() => {
    if (CBZ.game.state === 'playing' && CBZ.game.mode === 'survival') return true;
    // no pointer lock for a tool (see THE MATCH MUST NOT PAUSE below)
    if (CBZ.requestLock && !CBZ.requestLock._dc) { CBZ.requestLock = function () {}; CBZ.requestLock._dc = true; }
    const mb = document.querySelector('.mode-btn[data-mode="survival"]'); if (mb) mb.click();
    const pb = document.getElementById('playBtn'); if (pb) pb.click();
    return CBZ.game.state === 'playing' && CBZ.game.mode === 'survival';
  })()`, PATIENCE.play, 250);
  if (!playing) { fail("never entered a survival match"); throw new Error("no match"); }
  report.measures.msToPlayable = Date.now() - t0;
  say(`playable in ${report.measures.msToPlayable} ms`);
  /* THE MATCH MUST NOT PAUSE UNDER THE CHECK (2026-12-06). Everything below
     steps the sim itself, and stepSim does nothing while the game is not
     'playing'. Headless, the PLAY click takes the pointer lock and the lock
     can go again a moment later, and systems/camera.js pauses a playing
     match whose lock goes (measured: state 'paused' right after the match
     stood up, GL context fine, tab visible); systems/glcontext.js does the
     same for a hidden tab ("tools set it false") and a lost GL context. One
     such run reported a player who could not move and eleven disasters that
     NEVER went active, none of it the island's doing. Each new match below
     is put back in play after its reset and the reason it was not is
     printed (sweep.resumed). A page that RELOADED under the check
     (glcontext.js gives a lost context 9 s) is a different page: that
     fails, by name. */
  await rig.evl("CBZ.CONFIG.PAUSE_ON_HIDDEN = false; window.__dcPage = 1");

  // ---- 1. the match stands up --------------------------------------------
  const world = await rig.evl(`(() => {
    const A = CBZ.surv && CBZ.surv.arena, p = CBZ.player;
    let n = 0; if (CBZ.scene) CBZ.scene.traverse(() => n++);
    return { arena: !!A, radius: A ? A.radius : 0,
      ground: A && A.groundHeightAt ? A.groundHeightAt(p.pos.x, p.pos.z) : null,
      bots: CBZ.bots ? CBZ.bots.length : 0, hp: p.hp, dead: !!p.dead,
      py: p.pos.y, objects: n, dirState: CBZ.disasters ? CBZ.disasters.state() : null };
  })()`);
  /* DID A FRAME ACTUALLY DRAW?

     The search dropped core/renderer.js and this check passed, which is the
     most useful failure the oracle has had. Everything it asserts runs through
     CBZ.stepSim — the headless update path, which deliberately touches nothing
     GPU-side — so a page that boots, simulates a hundred bots and kills them
     with a tsunami while rendering NOTHING AT ALL looked identical to a working
     game. renderer.info is three.js's own count of what it drew, and it cannot
     be faked by a page that has no renderer.

     The screenshot is the second opinion: a real frame of an island under a
     storm compresses to tens of kilobytes, a black rectangle to about two. It
     is a signal, not an assertion — SwiftShader in headless is allowed to look
     however it looks. */
  const drew = await rig.evl(`(() => {
    const r = CBZ.renderer, i = r && r.info && r.info.render;
    return { hasRenderer: !!r, frames: i ? i.frame : -1, calls: i ? i.calls : -1,
             triangles: i ? i.triangles : -1,
             canvas: !!(r && r.domElement && r.domElement.width > 1) };
  })()`);
  report.measures.render = drew;
  if (!drew.hasRenderer) fail("no CBZ.renderer — nothing on this page can draw");
  else if (!(drew.frames > 0)) fail("the renderer has never drawn a frame");
  else if (!(drew.triangles > 0)) fail("frames drew, but zero triangles — the world is not in the scene");
  try {
    /* WITH A FUSE. Page.captureScreenshot waits for the compositor to hand it a
       frame, and this tool caps requestAnimationFrame — so on a page that has
       spent its budget the call simply never returns, and a minimizer trial
       sits there until its own kill timer fires seven minutes later. Measured:
       it cost a search most of an hour. The screenshot is a second opinion, so
       not getting one is not a failure. */
    const shot = await Promise.race([
      rig.send("Page.captureScreenshot", { format: "jpeg", quality: 70 }),
      new Promise((r) => setTimeout(() => r(null), 8000)),
    ]);
    const bytes = shot && shot.result && shot.result.data ? Math.round(shot.result.data.length * 0.75) : 0;
    report.measures.render.screenshotBytes = bytes;
    if (bytes > 0 && bytes < 3000) fail("the screen looks blank (" + bytes + "-byte frame)");
  } catch (_) {}

  report.measures.world = world;
  if (!world.arena) fail("no disaster arena after entering the match");
  if (!(world.radius > 50)) fail("arena radius looks wrong: " + world.radius);
  if (world.ground == null || !isFinite(world.ground)) fail("no ground height under the spawn");
  if (world.py < world.ground - 3) fail("player spawned below the ground");
  if (world.bots < 8) fail("bot field never spawned (" + world.bots + ")");
  if (world.dead || !(world.hp > 0)) fail("player starts dead");
  if (!world.dirState) fail("disaster director is not running");

  // ---- 3. the census (cheap, so take it before the long sweep) -------------
  report.census = await rig.evl("(" + JSON.stringify(CENSUS) + ").reduce((o, [k, e]) => {" +
    "try { o[k] = !!eval(e); } catch (_) { o[k] = false; } return o; }, {})");
  const missing = Object.keys(report.census).filter((k) => !report.census[k]);
  if (missing.length) fail("census missing: " + missing.join(", "));

  /* WHAT THREW ON THE WAY IN. This used to be thrown away — clearErrors() ran
     before the sweep so the roster's errors would be clean, and every
     load-time throw went with it. That is exactly how a slice missing a
     dependency passed: world/cellblock.js threw `roomShell is not a function`
     at load, the browser shrugged (a script tag that throws kills only itself)
     and the game ran anyway. It only became visible when the same files were
     concatenated for the app, where the throw took the next two hundred with
     it. A file that cannot load is a broken build whether or not the game
     limps on afterwards. */
  report.loadErrors = rig.errors.slice(0, 20);
  const bundleFailed = await rig.evl("window.__cbzBundleFailed || []");
  if (bundleFailed && bundleFailed.length) {
    report.bundleFailed = bundleFailed;
    fail(bundleFailed.length + " bundled files threw at load (" + bundleFailed[0] + ")");
  }
  if (report.loadErrors.length) fail(report.loadErrors.length + " errors during page load (" + report.loadErrors[0] + ")");

  /* CAN THE PLAYER ACTUALLY MOVE?

     Everything else this tool asserts happens TO the player. Nothing asked
     whether the game answers a key — so a build with no movement, no collision
     and no ground under the feet passed every check, which is how the search
     came to drop systems/physics.js. This holds W for a second and asserts
     three things a player would notice in that second: the body travelled, it
     is still on the ground, and it did not walk through the island.

     Input goes through CBZ.keys, which is what systems/input.js writes and what
     every movement path reads — the same door the touch stick and the gamepad
     use, so this covers all three. */
  const moved = await rig.evl(`(async () => {
    const p = CBZ.player, A = CBZ.surv.arena;
    // (paused under the check: see THE MATCH MUST NOT PAUSE above)
    const resumed = CBZ.game.state !== 'playing' ? { state: CBZ.game.state, gl: CBZ.glContextAudit ? CBZ.glContextAudit() : null } : null;
    if (resumed && CBZ.setState) CBZ.setState('playing');
    const x0 = p.pos.x, z0 = p.pos.z;
    CBZ.keys = CBZ.keys || {};
    CBZ.keys.w = CBZ.keys.W = CBZ.keys.ArrowUp = true;
    for (let i = 0; i < 90; i++) { CBZ.stepSim(1 / 60); if (i % 30 === 0) await new Promise(r => setTimeout(r, 0)); }
    CBZ.keys.w = CBZ.keys.W = CBZ.keys.ArrowUp = false;
    const d = Math.hypot(p.pos.x - x0, p.pos.z - z0);
    const ground = A.groundHeightAt(p.pos.x, p.pos.z);
    return { travelled: Math.round(d * 100) / 100, offGround: Math.round((p.pos.y - ground) * 100) / 100,
             inside: Math.hypot(p.pos.x - A.center.x, p.pos.z - A.center.z) < A.radius * 1.6, resumed };
  })()`, true);
  report.measures.movement = moved;
  if (moved.resumed) say("  (the match was " + moved.resumed.state + " before the walk, put back in play: " + JSON.stringify(moved.resumed.gl) + ")");
  if (!(moved.travelled > 0.5)) fail("the player does not move when the key is held (" + moved.travelled + " m in 1.5 s)");
  if (Math.abs(moved.offGround) > 2.5) fail("the player is not standing on the ground (" + moved.offGround + " m off it)");
  if (!moved.inside) fail("the player walked off the island");

  // ---- 2. every disaster runs ---------------------------------------------
  rig.clearErrors();
  const sweep = { ran: [], neverActive: [], ticks: 0 };
  if (!QUICK) {
    /* ONE FRESH MATCH PER DISASTER. force(id) only re-points the director at a
       slot in THIS run's shuffled order, so a hazard that outlives the tick
       budget (the tornado runs for a minute) leaves the ones behind it never
       reached — which is a fact about the harness, not about the game. A
       reset() before each force gives every def the same clean island, the
       same live bot field and a living player to threaten. */
    for (const id of (ONLY || ROSTER)) {
      const r = await rig.evl(`(async () => {
        if (!window.__dcPage) return { reloaded: true };
        CBZ.modes.survival.reset(CBZ.game);
        // a new match is in play (see THE MATCH MUST NOT PAUSE): say why it was not
        const resumed = CBZ.game.state !== 'playing' ? { state: CBZ.game.state, gl: CBZ.glContextAudit ? CBZ.glContextAudit() : null } : null;
        if (resumed && CBZ.setState) CBZ.setState('playing');
        if (!CBZ.disasters.force(${JSON.stringify(id)}${MAG ? ", { mag: " + (+MAG) + " }" : ""})) return { forced: false };
        let active = 0, ticks = 0, warned = 0, ended = false;
        for (let i = 0; i < 5400 && !ended; i++) {
          CBZ.stepSim(1 / 60); ticks++;
          const st = CBZ.disasters.state();
          if (st === 'warn') warned++;
          else if (st === 'active') { active++; if (active >= ${HOLD}) ended = true; }
          else if (active > 0) ended = true;              // it ran, and it is over
          if (i % 150 === 0) await new Promise(r => setTimeout(r, 0));
        }
        /* SETTLE, THEN AUDIT (2026-10-15). Owner: "pieces of buildings don't
           follow physics and sometimes fly way up in the air". Whatever this
           disaster broke gets up to eight seconds to come down and lie still,
           then CBZ.debrisAudit() (systems/debris.js + every source that owns
           loose pieces: collapse.js, the island's roof check, the tsunami
           field, the tornado's flyers) is asked what is hanging over nothing,
           what is still streaking, and what is up in the sky. */
        let settle = 0, quiet = 0;
        for (let k = 0; k < 480 && ended; k++) {
          CBZ.stepSim(1 / 60); settle++;
          if (k % 60 === 59 && CBZ.debrisAudit) {
            const a = CBZ.debrisAudit();
            const falling = (a.sources && a.sources.collapse ? a.sources.collapse.falling : 0)
              // the backwash still carrying the tsunami's wreckage (world/tsunami_debris.js)
              + (a.sources && a.sources.tsunami ? a.sources.tsunami.afloat || 0 : 0);
            // still for two checks running (a second apart): what a removed
            // support drops has had its frame to start falling
            if (a.debris.live === a.debris.asleep && !falling && !a.debris.gritAloft) { if (++quiet >= 2) break; } else quiet = 0;
          }
          if (k % 150 === 0) await new Promise(r => setTimeout(r, 0));
        }
        let pieces = null;
        if (CBZ.debrisAudit) {
          const a = CBZ.debrisAudit({ fast: 30, high: 120 });
          pieces = { floating: a.floating, roofHover: a.roofHover, fast: a.fast, high: a.high,
            maxSpeed: a.maxSpeed, maxHeight: a.maxHeight, live: a.live, settled: a.settled, settleTicks: settle,
            grit: a.debris.gritAloft + "/" + a.debris.gritFloating,
            why: [].concat(a.debris.floatList || [], (a.sources.collapse && a.sources.collapse.list) || [],
              (a.sources.island && a.sources.island.list) || [], (a.sources.trees && a.sources.trees.list) || [],
              (a.sources.tsunami && a.sources.tsunami.list) || [], (a.sources.tornado && a.sources.tornado.list) || [],
              (a.debris.highList || [])).slice(0, 8),
            trees: a.sources.trees ? { floating: a.sources.trees.floating, moved: a.sources.trees.moved, crowns: a.sources.trees.crowns } : null,
            // the curtain law: a high-water mark never stands above its wall or on a fallen building
            marks: (function () {
              const ts = CBZ.tsunamiScene && CBZ.tsunamiScene.audit ? CBZ.tsunamiScene.audit() : null;
              const fm = CBZ.flashflood && CBZ.flashflood.marksAudit ? CBZ.flashflood.marksAudit() : null;
              return { stained: ts && ts.built ? ts.stainedBuildings : 0, overWall: ts && ts.built ? ts.stainOverWall : 0,
                onFallen: (ts && ts.built ? ts.stainOnFallen : 0) + (fm ? fm.onFallen : 0), maxMarkM: ts && ts.built ? ts.maxMarkM : 0,
                floodMarks: fm ? fm.buildings : 0 };
            })(),
            bySource: Object.keys(a.sources).reduce(function (o, k) { const s = a.sources[k]; o[k] = (s.floating || 0) + (s.roofHover || 0) + "f/" + (s.high || 0) + "h"; return o; }, {}) };
        }
        const p = CBZ.player;
        // the wildfire reports what it did to the REAL island (fuel bed, houses, cars, cost)
        const fire = ${JSON.stringify(id)} === 'wildfire' && CBZ.wildfireAudit ? CBZ.wildfireAudit() : undefined;
        // the routed flood reports what it did on the real island
        const ff = ${JSON.stringify(id)} === 'flashflood' && CBZ.flashflood ? CBZ.flashflood.stats() : null;
        // what the vortex DID to the island (systems/tornado.js counters)
        const tw = (${JSON.stringify(id)} === "tornado" && CBZ.tornado && CBZ.tornado.audit) ? (function (a, pf) {
          const F = (CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.fragile) || [];
          const parts = F.map(function (b) { return CBZ.tornado.partsOf(b); });
          return { ef: a.path ? a.path.ef : -1, buildings: F.length,
            withRoofParts: parts.filter(function (p) { return p && p.roof > 0; }).length,
            separable: parts.filter(function (p) { return p && p.separable; }).length,
            roofsDamaged: a.roofsDamaged, roofsRemoved: a.roofsRemoved, wallsDown: a.wallsDown, buildingsFailed: a.buildingsFailed,
            housesSwept: a.housesSwept, treesDown: a.treesDown, carsMoved: a.carsMoved, carsRolled: a.carsRolled, carsThrown: a.carsThrown,
            debrisLofted: a.debrisLofted, scarSections: a.scarSections, hailStones: a.hailStones, perf: pf };
        })(CBZ.tornado.audit(), CBZ.tornado.perf()) : undefined;
        return { forced: true, active, warned, ticks, ended, resumed, tornado: tw, pieces, flood: ff ? { grid: ff.grid, maxDepth: +(+ff.maxDepth).toFixed(2), frontSpeed: +(+ff.frontSpeed).toFixed(2),
                   carsSwept: ff.carsSwept, carsFloated: ff.carsFloated, lids: ff.lidsPopped, bridges: ff.bridges, rooms: ff.roomsFlooded, frameMs: ff.frameMs, solveMs: ff.solveMsPerFrame, bodyMs: ff.bodyMsPerFrame, surfaceMs: ff.renderMsPerFrame, worstMs: ff.worstFrameMs, uploadKB: Math.round((ff.uploadBytes || 0) / 1024), silt: ff.siltArea, events: (CBZ.flashflood.events() || []).slice(0, 12) } : null, fire,
                 x: p.pos.x, y: p.pos.y, z: p.pos.z,
                 live: CBZ.bots ? CBZ.bots.filter(b => !b.dead).length : 0,
                 killed: CBZ.bots ? CBZ.bots.filter(b => b.dead).length : 0 };
      })()`, true);
      if (r.reloaded) { fail(id + ": the page reloaded under the check (a lost GL context it gave up on): this run is void"); break; }
      sweep.ticks += r.ticks || 0;
      sweep.ran.push({ id, ...r });
      if (r.resumed) { sweep.resumed = (sweep.resumed || 0) + 1; say("  (" + id + ": the match was " + r.resumed.state + " after its reset, put back in play: " + JSON.stringify(r.resumed.gl) + ")"); }
      if (!r.forced) fail(id + ": the director does not know this disaster");
      else if (!r.active) sweep.neverActive.push(id);
      if (r.x != null && !(isFinite(r.x) && isFinite(r.y) && isFinite(r.z))) fail(id + ": player position went NaN");
      say(`  ${id.padEnd(11)} ${r.active ? String(r.active).padStart(4) + " active ticks · killed " + r.killed : "NEVER ACTIVE"}`);
      if (r.flood) say("              flood: " + JSON.stringify(r.flood));
      if (r.fire) say("              fire: " + JSON.stringify(r.fire));
      if (r.tornado) say("              " + JSON.stringify(r.tornado));
      if (r.pieces) {
        const P = r.pieces;
        say("              pieces: floating " + P.floating + " (roof " + P.roofHover + ") · >30 m/s " + P.fast + " (max " + P.maxSpeed + ") · >120 m " + P.high
          + " (max " + P.maxHeight + " m) · live " + P.live + " · settled " + P.settled + " · settle " + P.settleTicks + " ticks · " + JSON.stringify(P.bySource));
        if (P.floating > 0) fail(id + ": " + P.floating + " pieces resting on nothing after it ended " + JSON.stringify(P.why));
        if (P.high > 0) fail(id + ": " + P.high + " pieces more than 120 m up (max " + P.maxHeight + " m) " + JSON.stringify(P.why));
        if (P.trees) say("              trees: floating " + P.trees.floating + " · moved " + P.trees.moved + " · loose crowns " + P.trees.crowns);
        if (P.marks) {
          say("              marks: " + JSON.stringify(P.marks));
          if (P.marks.overWall > 0) fail(id + ": " + P.marks.overWall + " high-water marks stand above their wall (the curtain)");
          if (P.marks.onFallen > 0) fail(id + ": " + P.marks.onFallen + " high-water marks left standing on fallen buildings");
        }
      } else if (r.forced) fail(id + ": no CBZ.debrisAudit on this page");
    }
    /* THE RESET LEAVES NOTHING. A new match after the whole roster: every
       piece of every disaster is gone (or was put back), not lying around or
       hanging in the next match's sky. */
    const after = await rig.evl(`(async () => {
      CBZ.modes.survival.reset(CBZ.game);
      for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 60);
      const a = CBZ.debrisAudit ? CBZ.debrisAudit() : null;
      const owners = {};
      if (CBZ.debris && CBZ.debris.forEachLive) CBZ.debris.forEachLive(function (b) { owners[b.owner] = (owners[b.owner] || 0) + 1; });
      return a ? { floating: a.floating, high: a.high, live: a.live, settled: a.settled, grit: a.debris.gritAloft + a.debris.gritFloating, owners: owners } : null;
    })()`, true);
    sweep.afterReset = after;
    if (after) {
      say("  after reset   pieces: live " + after.live + " · settled " + after.settled + " · floating " + after.floating + " · >120 m " + after.high);
      if (after.floating > 0 || after.high > 0 || after.live > 0 || after.settled > 0) fail("the match reset left pieces behind " + JSON.stringify(after));
    }
    if (sweep.neverActive.length) fail("never reached active: " + sweep.neverActive.join(", "));
  } else {
    const r = await rig.evl(`(async () => { let active = 0;
      for (let i = 0; i < 1800; i++) { CBZ.stepSim(1/60); if (CBZ.disasters.state() === 'active') active++;
        if (i % 150 === 0) await new Promise(r => setTimeout(r, 0)); }
      return { active, cur: CBZ.disasters.current() }; })()`, true);
    sweep.quick = r;
    if (!r.active) fail("no disaster reached its active phase in 30 s");
  }
  report.measures.sweep = sweep;

  /* THE SHARK-BRAIN CHAIN. Two files capture-and-wrap CBZ.sharkBrain and both
     re-arm from a per-frame pass; when the re-arm test was "am I on top?" they
     wrapped each other forever — two links a frame — and a match died of a
     stack overflow inside the wildlife tick after about ninety seconds. The
     depth is a RATCHET: three links (shark + predation + orca) after tens of
     thousands of simulated ticks, and it may never grow. */
  const brainChain = await rig.evl("CBZ.marineAudit ? CBZ.marineAudit().brainChain : 0");
  report.measures.brainChain = brainChain;
  if (brainChain > 6) fail("shark brain wrapper chain is " + brainChain + " links deep — a per-frame re-wrap is back");

  report.measures.heapMB = await rig.evl("performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : null");

  // ---- what threw, and what never arrived ---------------------------------
  report.errors = rig.errors.slice(0, 20);
  const netErrors = rig.netErrors.filter((e) => !/favicon/i.test(e));
  if (netErrors.length) { report.netErrors = netErrors.slice(0, 20); fail(netErrors.length + " failed resource loads (" + netErrors[0] + ")"); }
  if (report.errors.length) fail(report.errors.length + " uncaught errors (" + report.errors[0] + ")");

  report.measures.net = {
    requests: await rig.evl("performance.getEntriesByType('resource').length"),
    scripts: await rig.evl("document.querySelectorAll('script[src]').length"),
    jsBytes: await rig.evl("performance.getEntriesByType('resource').filter(r=>/\\.js(\\?|$)/.test(r.name)).reduce((a,r)=>a+(r.decodedBodySize||0),0)"),
  };
} catch (e) {
  if (!report.fails.length) fail(String((e && e.message) || e));
  report.errors = rig.errors.slice(0, 20);
} finally {
  await rig.close();
}

report.ok = report.fails.length === 0;
if (JSON_OUT) console.log(JSON.stringify(report, null, 1));
else {
  const m = report.measures;
  console.log("");
  console.log("  page            " + report.url);
  if (m.net) console.log("  requests / JS   " + m.net.requests + " / " + (m.net.jsBytes / 1048576).toFixed(2) + " MB  (" + m.net.scripts + " script tags)");
  if (m.msToPlayable) console.log("  time to play    " + m.msToPlayable + " ms  (engine at " + m.msToEngine + " ms)");
  if (m.world) console.log("  world           radius " + Math.round(m.world.radius) + " · " + m.world.bots + " bots · " + m.world.objects + " objects");
  if (m.sweep && m.sweep.ran.length) console.log("  roster          " + m.sweep.ran.length + " disasters · " + m.sweep.ticks + " ticks");
  if (m.heapMB) console.log("  heap            " + m.heapMB + " MB");
  console.log("");
  if (report.ok) console.log("  DISASTER-CHECK: ok");
  else { console.log("  DISASTER-CHECK: FAIL"); for (const f of report.fails) console.log("    - " + f); }
  if (report.errors.length) { console.log("  errors:"); for (const e of report.errors.slice(0, 8)) console.log("    ! " + e); }
}
process.exit(report.ok ? 0 : 1);
