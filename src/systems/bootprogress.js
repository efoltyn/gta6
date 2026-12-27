/* ============================================================
   systems/bootprogress.js: WHAT THIS PAGE'S LOADS ARE MADE OF.

   The loading screen itself is core/loadscreen.js, one for every
   game: the picture, the line, the thread that draws while this
   one is in a builder, what each step took here last time. This
   file knows what is loaded on the engine's page: which game's
   card it is, which steps are coming and, for the first visit on
   a machine, about how long each takes.

   The world modules say where the build is with CBZ.bootStep(key):
   city/world.js, city/worldmap.js (one step for every landmass
   builder; they are all registered when the page is parsed, so
   the list is known before the build begins), city/mode.js,
   core/prisonlazy.js, world/disaster_arena.js; systems/state.js
   for the start of the run and for the wait after the build.

     CBZ.bootMeter.ahead(mode)            PLAY would load this one
     CBZ.bootMeter.show(mode, worldOnly)  card up, plan made
     CBZ.bootStep(key)                    this step begins
     CBZ.bootMeter.finish(cb)             fill, hand over, then cb()
     CBZ.bootMeter.fail()                 it did not come up
   `?cfg_BOOT_METER=0` no card: the buttons build at once.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, LS = CBZ && CBZ.loadScreen;
  if (!CBZ || !LS) return;
  const CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CFG.BOOT_METER == null) CFG.BOOT_METER = true;

  // The first visit's guesses, in ms. From the second on it is what this machine did.
  const SEED = {
    "boot:reset": 700, "boot:save": 250, "boot:bakes": 500,
    "city:core": 3200, "city:buildings": 2600, "city:expansion": 1200,
    "lm:biome_snow.js": 4560, "lm:continent.js": 4100, "lm:minicities.js": 2760, "lm:packages.js": 1450,
    "lm:biome_desert.js": 1230, "lm:biome_farmland.js": 1230, "lm:countries.js": 1050, "lm:wildlife.js": 665,
    "lm:roadrules.js": 435, "lm:govcomplex.js": 410, "lm:island_speedway.js": 380, "lm:island_airport.js": 380, "lm:biome_forest.js": 350,
    "city:props": 1500, "city:beach": 420, "city:finish": 1600, "city:batch": 1800, "city:pop": 1400, "city:traffic": 700, "city:run": 900,
    "prison:build": 1500, "boot:frame": 2500, "boot:frames": 3500, "boot:look": 2000,
  };
  const CITY = { "boot:frame": 4000, "boot:frames": 5000, "boot:look": 3000 }, AGAIN = { "boot:reset": 400, "boot:frame": 300, "boot:frames": 350, "boot:look": 60 };

  // whose picture: the mode's, and on the city's page whose city it is
  function gameOf(mode) {
    if (mode !== "city") return LS.GAMES[mode] ? mode : "escape";
    return document.documentElement.classList.contains("pres-game") ? "president" : CBZ.FRONTIER ? "frontier" : CBZ.stickLook ? "stick" : "city";
  }

  // the city's build, in the order city/worldmap.js runs it
  function cityWorld() {
    const list = (CBZ._landmassBuilders || []).slice().sort(function (a, b) { return a.order - b.order; });
    const out = ["city:core", "city:buildings", "city:expansion"].concat(list.map(function (b, i) { return b.bootKey || "lm:#" + i; }), "city:props", "city:beach", "city:finish");
    if (CBZ.slice) out.push("city:slice");
    return out;
  }
  // worldOnly: a tile on the title was pressed; the world is built and no life begins
  function stepsOf(mode, worldOnly) {
    const out = [];
    if (!worldOnly) out.push("boot:reset");
    if (mode === "city") { if (!(CBZ.city && CBZ.city.built)) out.push.apply(out, cityWorld()); if (!worldOnly) out.push("city:batch", "city:pop", "city:traffic", "city:run"); }
    if (CBZ.prisonNeededBy && CBZ.prisonNeededBy(mode)) out.push("prison:build");         // (core/prisonlazy.js: built when it is first entered)
    out.push("boot:frame", "boot:frames"); if (!worldOnly) out.push("boot:look");
    return out;
  }

  // steps the menu has taken already (systems/state.js builds the city while he reads): they are not in the plan
  const early = new Set(), seen = new Set(); let last = null;
  function step(key) { if (LS.active()) LS.step(key); else if (key) { early.add(key); last = key; } }
  function show(mode, worldOnly) {
    // a second life in a world that stands is another load than the first: it has times of its own
    const slot = gameOf(mode) + (CBZ.slice ? "." + CBZ.slice.name : "") + (worldOnly ? ".world" : seen.has(mode) ? ".again" : ""), G = worldOnly || !seen.has(mode) ? (mode === "city" ? CITY : {}) : AGAIN;
    const steps = stepsOf(mode, worldOnly).filter(function (k) { return !early.has(k) || k === last; }).map(function (k) { return [k, G[k] || SEED[k] || (k.indexOf("lm:") ? 400 : 260), k === last]; });
    LS.load(gameOf(mode), { steps: steps, slot: slot, skip: Array.from(early) });
    early.clear(); last = null; if (!worldOnly) seen.add(mode);
  }

  CBZ.bootMeter = {
    ahead: function (mode) { if (CFG.BOOT_METER !== false) LS.warm(gameOf(mode)); },       // (a menu is read, and PLAY would be this)
    show: show, hide: LS.hide, step: step, finish: LS.done, fail: LS.fail, active: LS.active,
    // "worker": it moves whatever this thread does; "dom": when this thread has a turn
    mode: function () { const m = LS.mode(); return m === "page" ? "dom" : m; },
    log: LS.log, askTape: LS.askTape, tape: LS.tape, measured: LS.measured, weights: LS.weights,
  };
  CBZ.bootStep = step;
})();
