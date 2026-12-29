/* tools/probes/phone-stress.js — ONE RECORDER, SIX SCENARIOS, for the warm phone world.

   Runs INSIDE the page (tools/speed.mjs --ask eval --eval-file, rAF held), through the
   game's own entry points. tools/phone-probe.mjs is the one-line way to run it:

     node tools/phone-probe.mjs white            # near-white reading at 3 aerial views (B-2, real air start)
     node tools/phone-probe.mjs b2               # B-2: cruise, bomb salvos, JDAMs, one nuke, aftermath
     node tools/phone-probe.mjs car              # steal a car, full-speed into a building wall
     node tools/phone-probe.mjs tank             # Abrams: main gun into cars, then drive over a row
     node tools/phone-probe.mjs plane            # the B-2 flown into the side of the tallest building
     node tools/phone-probe.mjs pools            # read-only: counters and memory, no stepping

   Or by hand (two evals): load this file once, then
     node tools/speed.mjs --ask eval 'window.__phoneProbe.run("b2",{salvos:1,nuke:false})' --device phone --timeout-s 300

   WHAT IT RETURNS (compact JSON): per phase { n, med, p95, max, over33, over100, sim, render,
   calls, callsMax, trisMaxM }; the ten worst steps with their top three updaters; every pool as
   [start, peak, end]; `grew` = what ended above where it started; `notes` = every guard that
   fired. A step that cannot be staged returns { notStaged: "<reason>" } instead of throwing.

   PROBE AFFORDANCES (things a player cannot do, each named in `notes` when used):
     - the aircraft is flown on a RAIL (position, heading, level wings set before every frame) so
       the route is identical on every run; release, fall and impact are the game's own;
     - the bomb bay is refilled between salvos (a real load is 16 + 4 + 3);
     - the stolen car is moved to a clear run-up and held at speed until it meets the wall;
     - the tank's gun cool-down is cleared between shots; its targets are parked dead ahead;
     - the quality governor is locked for the run (it reads real time between hand-stepped frames).
   The nuke's fall is stepped SIM-ONLY (no render) to keep the run short; that phase says so. */
(function () {
  "use strict";
  var W = typeof window !== "undefined" ? window : globalThis;
  var C = W.CBZ, S = W.__speed || null;
  var DT = 1 / 60;
  var now = function () { return W.performance.now(); };
  var sleep = function (ms) { return new Promise(function (r) { W.setTimeout(r, ms); }); };
  var num = function (v, d) { return typeof v === "number" && isFinite(v) ? +v.toFixed(d == null ? 2 : d) : null; };
  var wrap = function (a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  var get = function (path) { try { return path.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, C); } catch (e) { return undefined; } };
  var fnOf = function (path) { var f = get(path); return typeof f === "function" ? f : null; };
  var tryCall = function (path, args) { var f = fnOf(path); if (!f) return { ok: false, missing: true }; try { var p = path.lastIndexOf("."); return { ok: true, v: f.apply(p < 0 ? C : get(path.slice(0, p)), args || []) }; } catch (e) { return { ok: false, err: String(e && e.message || e) }; } };

  /* ---------------------------------------------------------------- stats */
  function quant(sorted, q) { if (!sorted.length) return 0; var i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1)); return sorted[i]; }
  function summarize(rows) {
    var ms = rows.map(function (r) { return r.ms; }).sort(function (a, b) { return a - b; });
    var pick = function (k) { var a = rows.map(function (r) { return r[k] || 0; }).sort(function (x, y) { return x - y; }); return a; };
    var calls = pick("calls"), tris = pick("tris");
    return { n: rows.length, med: num(quant(ms, 0.5)), p95: num(quant(ms, 0.95)), max: num(ms.length ? ms[ms.length - 1] : 0),
      over33: ms.filter(function (v) { return v > 33.4; }).length, over100: ms.filter(function (v) { return v > 100; }).length,
      sim: num(quant(pick("sim"), 0.5)), render: num(quant(pick("render"), 0.5)),
      calls: quant(calls, 0.5), callsMax: calls.length ? calls[calls.length - 1] : 0, trisMaxM: num((tris.length ? tris[tris.length - 1] : 0) / 1e6) };
  }

  /* ---------------------------------------------------------------- pools */
  var POOLS = {
    geo: function () { return C.renderer.info.memory.geometries; },
    tex: function () { return C.renderer.info.memory.textures; },
    prog: function () { return C.renderer.info.programs.length; },
    sceneKids: function () { return C.scene.children.length; },
    colliders: function () { return C.colliders.length; },
    cars: function () { return C.cityCars.length; },
    husks: function () { var h = C.cityCarHusks(); return typeof h === "number" ? h : (h && h.length != null ? h.length : null); },
    bombsInAir: function () { return C.strategicBombRunState().inAir; },
    waves: function () { return C.impact.waveCount(); },
    missiles: function () { return C.cityMissileStats().live; },
    craters: function () { return C.craterAudit().craters; },
    nukeClouds: function () { return C.nukeFxDebug().activeCount; },
    demolitions: function () { return C.cityDemolition.count(); },
    fractures: function () { return C.cityFracture.liveCount(); },
    glass: function () { return C.cityGlassRecs.length; },
    flashLights: function () { return C.blastFlashLightCount(); },
  };
  var GROUPS = {   // one call, several numbers
    mem: function () { var m = S.memRead(); return { heapMB: m.heap, gpuMB: m.gpu, bufMB: m.buf, texMB: m.tex, phoneMB: m.phone, nBuf: m.nBuf, nTex: m.nTex }; },
    struct: function () { var d = C.structure.debug(); return { stDamaged: d.damaged, stCollapsing: d.collapsing, stQueued: d.queued, stBurning: d.burning, stYielding: d.yielding }; },
    coll: function () { var d = C.collapse.debug(); return { coJobs: d.jobs && d.jobs.length, coBodies: d.bodies, coFrags: d.frags, coSettled: d.settled, coSkins: d.skins }; },
    debris: function () { var d = C.debris.stats(); return { dbLive: d.live, dbStatic: d.static, dbKept: d.kept, dbGrit: d.grit, dbDust: d.dust }; },
    vol: function () { var a = C.volfx.audit(); return { vxBlasts: a.blasts, vxFires: a.fires, vxHeavy: a.heavy, vxSparks: a.sparks, vxClods: a.clods, vxGlares: a.glares }; },
    fx: function () { var a = C.blastFxAudit(); return { fxMarks: a.marks, fxSoot: a.soot, fxFires: a.fires, fxColumns: a.columns, fxPuffsLive: a.puffsLive, fxPuffPooled: a.puffPooled }; },
    air: function () { var a = C.cityAircraftImpact.debug(); return { acTracked: a.tracked && a.tracked.length, acWrecks: a.wrecks, acTumbles: a.tumbles }; },
  };
  function readPools(missing) {
    var out = {}, k;
    if (!S && typeof W.performance.memory === "object") out.heapMB = +(W.performance.memory.usedJSHeapSize / 1048576).toFixed(1);
    for (k in POOLS) { try { var v = POOLS[k](); if (typeof v === "number" && isFinite(v)) out[k] = v; } catch (e) { if (missing) missing[k] = 1; } }
    for (k in GROUPS) { try { var g = GROUPS[k](); for (var j in g) if (typeof g[j] === "number" && isFinite(g[j])) out[j] = g[j]; } catch (e) { if (missing) missing[k] = 1; } }
    return out;
  }
  function lookNow() {
    var o = {};
    try { var r = C.renderer, cv = r.domElement; o.pixelRatio = num(r.getPixelRatio()); o.buffer = cv.width + "x" + cv.height; o.dpr = W.devicePixelRatio; } catch (e) {}
    try { o.tier = C.qualityLevel; o.dynRes = C.dynResScale; o.auto = C.qualityAuto; o.gov = C.qualityAutoStats || null; o.device = C.deviceClass; } catch (e) {}
    try { var f = C.scene.fog; if (f) o.fog = { near: num(f.near, 0), far: num(f.far, 0), color: "#" + f.color.getHexString() }; } catch (e) {}
    try { var sg = C.sight(); o.sight = { far: num(sg.far, 0), near: num(sg.near, 0), detail: num(sg.detail, 0), build: num(sg.build, 0), reach: num(sg.reach, 0), camFar: num(sg.camFar, 0), airborne: !!sg.airborne }; } catch (e) {}
    try { o.cam = { near: C.camera.near, far: C.camera.far, y: num(C.camera.position.y, 0) }; } catch (e) {}
    return o;
  }

  /* ------------------------------------------------------------- recorder */
  function Recorder(opts) {
    opts = opts || {};
    this.poolEvery = opts.poolEvery || 15;
    this.phases = []; this.cur = null; this.notes = []; this.worst = []; this.frame = 0; this.missing = {};
    this.p0 = readPools(this.missing); this.pPeak = {}; this.pEnd = this.p0;
    for (var k in this.p0) this.pPeak[k] = this.p0[k];
    this.look0 = lookNow(); this.harness = !!(S && S.step);
    if (S) { try { if (S.wrapUpdaters) S.wrapUpdaters(); } catch (e) { this.note("wrapUpdaters: " + e.message); } try { if (S.wrapRender) S.wrapRender(); } catch (e) { this.note("wrapRender: " + e.message); } }
    else this.note("no window.__speed: frames are stepped with CBZ.stepSim + CBZ.renderFrame, no per-updater attribution");
  }
  Recorder.prototype.note = function (s) { if (this.notes.length < 60 && this.notes.indexOf(s) < 0) this.notes.push(s); };
  Recorder.prototype.phase = function (name) { this.samplePools(); this.cur = { name: name, rows: [] }; this.phases.push(this.cur); return this.cur; };
  Recorder.prototype.samplePools = function () {
    var p = readPools(null); this.pEnd = p;
    for (var k in p) { if (this.p0[k] == null) this.p0[k] = p[k]; if (this.pPeak[k] == null || p[k] > this.pPeak[k]) this.pPeak[k] = p[k]; }
  };
  /* one real frame: the game's own loop() through the harness, else sim + render by hand */
  Recorder.prototype.one = function (simOnly) {
    var row = { ms: 0, sim: 0, render: 0, calls: 0, tris: 0, top: [] }, t0 = now();
    if (simOnly) {
      if (!fnOf("stepSim")) throw new Error("CBZ.stepSim missing");
      C.stepSim(DT); row.ms = row.sim = now() - t0; row.simOnly = 1;
    } else if (this.harness) {
      var rows = S.step(1, { perUpdater: true }), r = rows && rows[0];
      if (r && !r.empty) {
        row.ms = r.cpu != null ? r.cpu : now() - t0; row.sim = r.sim || 0; row.render = r.render || 0; row.calls = r.calls || 0; row.tris = r.tris || 0;
        var u = r.u || {}, a = null, b = null, c = null;               // top three updaters, one pass
        for (var k in u) { var v = u[k]; if (!(v > 0.05)) continue; var e = [k, v];
          if (!a || v > a[1]) { c = b; b = a; a = e; } else if (!b || v > b[1]) { c = b; b = e; } else if (!c || v > c[1]) c = e; }
        row.top = [a, b, c].filter(Boolean).map(function (x) { return [x[0].replace(/^([ua])@(-?[0-9.]+) (src\/)?/, "$1$2 "), num(x[1])]; });
      } else { row.ms = now() - t0; row.empty = 1; this.note("harness returned an empty frame (no rAF callback pending)"); }
    } else {
      C.stepSim(DT); row.sim = now() - t0; var t1 = now(); C.renderFrame(); row.render = now() - t1; row.ms = now() - t0;
      try { row.calls = C.renderer.info.render.calls; row.tris = C.renderer.info.render.triangles; } catch (e) {}
    }
    row.i = this.frame++;
    if (!this.cur) this.phase("unnamed");
    this.cur.rows.push(row);
    var w = this.worst;                                                 // keep the ten slowest
    if (w.length < 10 || row.ms > w[w.length - 1].ms) { w.push({ ph: this.cur.name, i: row.i, ms: row.ms, sim: row.sim, render: row.render, calls: row.calls, top: row.top, simOnly: row.simOnly }); w.sort(function (x, y) { return y.ms - x.ms; }); if (w.length > 10) w.length = 10; }
    if (row.i % this.poolEvery === 0) this.samplePools();
    return row;
  };
  /* n frames; before(i) sets the controls for that frame; until(row, i) === true stops early */
  Recorder.prototype.step = function (n, before, until, simOnly) {
    var last = null;
    for (var i = 0; i < n; i++) { if (before) before(i); last = this.one(simOnly); if (until && until(last, i)) return { stopped: i + 1, row: last }; }
    return { stopped: 0, row: last, n: n };
  };
  Recorder.prototype.report = function (extra) {
    this.samplePools();
    var pools = {}, grew = [], k;
    for (k in this.pEnd) {
      var a = this.p0[k], p = this.pPeak[k], e = this.pEnd[k];
      pools[k] = [num(a, 1), num(p, 1), num(e, 1)];
      var tol = /MB$/.test(k) ? Math.max(2, a * 0.02) : Math.max(1, a * 0.02);
      if (e - a > tol) grew.push({ k: k, start: num(a, 1), peak: num(p, 1), end: num(e, 1) });
    }
    grew.sort(function (x, y) { return (y.end - y.start) / Math.max(1, y.start) - (x.end - x.start) / Math.max(1, x.start); });
    var out = { ok: true, frames: this.frame, harness: this.harness, look: this.look0, lookEnd: lookNow(),
      phases: this.phases.filter(function (p) { return p.rows.length; }).map(function (p) { var s = summarize(p.rows); s.name = p.name; return s; }),
      worst: this.worst.map(function (w) { return { ph: w.ph, i: w.i, ms: num(w.ms), sim: num(w.sim), render: num(w.render), calls: w.calls, top: w.top, simOnly: w.simOnly }; }),
      pools: pools, grew: grew, poolsMissing: Object.keys(this.missing), notes: this.notes,
      errs: S && S.errs && S.errs.length ? S.errs.slice(-6) : undefined };
    for (k in extra || {}) out[k] = extra[k];
    return out;
  };

  /* ------------------------------------------------------- shared staging */
  var keysOff = function () { try { var k = C.keys; if (k) { k.w = k.a = k.s = k.d = false; k[" "] = false; } } catch (e) {} };
  var alive = function () { try { var p = C.player; if (p && !p.dead && p.maxHp) p.hp = p.maxHp; } catch (e) {} };
  function preflight() {
    if (!C || !C.game || !C.player || !C.renderer) return "CBZ not ready";
    if (C.game.mode !== "city") return "mode is " + C.game.mode + ", not city";
    if (C.game.state !== "playing") return "game state is " + C.game.state + ", not playing";
    if (C.player.dead) return "player is dead (reload the world: node tools/speed.mjs --ask reload --device phone)";
    return null;
  }
  function placeAt(R, name) {
    try { var sp = S && S.spots && S.spots()[name || "downtown"]; if (sp && S.place) { S.place({ x: sp.x, y: sp.y, z: sp.z }); return { x: sp.x, z: sp.z }; } } catch (e) { R.note("placeAt: " + e.message); }
    R.note("could not place the player at spot '" + (name || "downtown") + "'; using where they stand"); return null;
  }
  /* real buildings as boxes: { cx, cz, hw, hd, y0, y1 } */
  function buildings() {
    var out = [];
    try { var recs = C.airspace.records(); for (var i = 0; i < recs.length; i++) { var r = recs[i]; if (r.src !== "metro" && r.lot && !r.lot.demolished && Math.abs(r.yaw || 0) < 0.02) out.push({ cx: r.cx, cz: r.cz, hw: r.hw, hd: r.hd, y0: r.y0, y1: r.y1 }); } } catch (e) {}
    if (!out.length) { try { var L = C.structure.allLots(); for (var j = 0; j < L.length; j++) { var b = L[j].building; if (b && !L[j].demolished && b.ox != null && b.w > 2) out.push({ cx: b.ox, cz: b.oz, hw: b.w / 2, hd: b.d / 2, y0: b.gy || 0, y1: (b.gy || 0) + (b.h || (b.storeys || 1) * (b.FH || 3.2)) }); } } catch (e) {} }
    return out;
  }
  function cityCentre(bl) { var x = 0, z = 0; for (var i = 0; i < bl.length; i++) { x += bl[i].cx; z += bl[i].cz; } return bl.length ? { x: x / bl.length, z: z / bl.length } : { x: 0, z: 0 }; }

  /* The B-2 the way the pilot origin gets it (city/origins.js ensureAirPickLoaded): stream the
     fort, load the model, strategicEnsureB2, then cityAirborneStart. Returns { craft, hd(dirX,dirZ) }. */
  async function enterB2(R, o) {
    var P = C.player;
    if (!fnOf("strategicEnsureB2") || !fnOf("strategicB2Rec") || !fnOf("cityAirborneStart")) return { err: "strategicEnsureB2 / strategicB2Rec / cityAirborneStart missing" };
    var craft = P._aircraft || null, rec = tryCall("strategicB2Rec").v || null;
    if (craft && !(rec && craft.sourceRec === rec)) return { err: "the player already flies another aircraft" };
    if (!craft && P.driving) return { err: "the player is driving something; reload the world first" };
    if (!craft) {
      R.phase("b2-enter");
      var site = tryCall("protectedSite", ["b2-pad"]).v || null, t0 = now(), asked = false;
      rec = null;
      while (now() - t0 < (o.waitS || 40) * 1000) {
        if (site) tryCall("streamEnsurePoint", [site.cx, site.cz, 650]);
        tryCall("fortBrandtFleet.ensure");
        if (!asked && fnOf("milModels.has") && !C.milModels.has("b2_spirit")) { tryCall("milModels.load", [["b2_spirit"]]); asked = true; }
        var e = tryCall("strategicEnsureB2"); if (e.err) R.note("strategicEnsureB2 threw: " + e.err);
        rec = tryCall("strategicB2Rec").v || null;
        if (rec && !rec.destroyed && rec.group) break;
        rec = null; R.step(2, alive); await sleep(60);
      }
      if (!rec) return { err: "the B-2 never appeared in " + (o.waitS || 40) + " s (model loaded: " + (fnOf("milModels.has") ? C.milModels.has("b2_spirit") : "?") + ", b2-pad site: " + !!site + ")" };
      craft = C.cityAirborneStart(rec, { alt: o.alt || 600, speed: o.speed || 170, heading: 0 });
      if (!craft || P._aircraft !== craft) return { err: "cityAirborneStart refused (rec._ferry " + !!rec._ferry + ", destroyed " + !!rec.destroyed + ")" };
    }
    /* which way is heading h? planeStep rebuilds vx/vz from the heading every frame: read it at two headings */
    var h0 = 0, f = function () { var m = Math.hypot(craft.vx || 0, craft.vz || 0); return m > 1e-3 ? Math.atan2(craft.vx / m, craft.vz / m) : null; };
    var hold = function (h) { return function () { alive(); craft.heading = h; craft.pitch = 0; craft.roll = 0; craft.airspeed = craft.speed = o.speed || 170; }; };
    R.step(2, hold(h0)); var a0 = f(); R.step(2, hold(h0 + 0.4)); var a1 = f();
    var sgn = 1, off = 0;
    if (a0 == null || a1 == null) R.note("heading calibration: no velocity read; assuming forward = (sin h, cos h)");
    else { var d = wrap(a1 - a0); sgn = d < 0 ? -1 : 1; off = a0; if (Math.abs(Math.abs(d) - 0.4) > 0.15) R.note("heading calibration odd: 0.4 rad of heading turned the velocity " + num(d, 3) + " rad"); }
    return { craft: craft, rec: rec, hd: function (dx, dz) { return h0 + sgn * wrap(Math.atan2(dx, dz) - off); } };
  }
  /* the rail: a straight leg from (x,z) along (dx,dz) at height y and speed v; t in seconds */
  function rail(craft, leg, t) {
    alive();
    craft.pos.x = leg.x + leg.dx * leg.v * t; craft.pos.z = leg.z + leg.dz * leg.v * t; craft.pos.y = leg.y;
    craft.heading = leg.h; craft.pitch = 0; craft.roll = 0; craft.airspeed = craft.speed = leg.v;
  }
  function leg(B, x, z, tx, tz, y, v) { var dx = tx - x, dz = tz - z, m = Math.hypot(dx, dz) || 1; return { x: x, z: z, dx: dx / m, dz: dz / m, y: y, v: v, h: B.hd(dx / m, dz / m), len: m }; }
  var flying = function (craft) { return C.player._aircraft === craft && !craft.destroyed; };

  /* ------------------------------------------------------- white reading */
  function readFrame() {
    var gl = C.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    C.renderFrame(); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { w: w, h: h, px: px };
  }
  /* horizon as a line in GL rows (0 = bottom): yL at the left edge, yR at the right */
  function horizon(cam, h) {
    var T = W.THREE, e = cam.matrixWorld.elements, fx = -e[8], fz = -e[10], m = Math.hypot(fx, fz);
    if (m < 0.05) return { yL: h, yR: h, down: true };
    fx /= m; fz /= m;
    var pt = function (ang) { var c = Math.cos(ang), s = Math.sin(ang), v = new T.Vector3(cam.position.x + (fx * c - fz * s) * 1e6, cam.position.y, cam.position.z + (fx * s + fz * c) * 1e6).project(cam); return v; };
    var a = pt(-0.35), b = pt(0.35);
    if (!isFinite(a.y) || !isFinite(b.y) || Math.abs(b.x - a.x) < 1e-4) return { yL: h, yR: h, down: true };
    var k = (b.y - a.y) / (b.x - a.x), yAt = function (x) { return ((a.y + k * (x - a.x)) * 0.5 + 0.5) * h; };
    var l = yAt(-1), r = yAt(1);
    return a.x < b.x ? { yL: l, yR: r } : { yL: r, yR: l };
  }
  /* near-white = min channel > 225 and spread < 18 (the coordinator's measure) */
  function countWhite(F, hz, wantMap) {
    var w = F.w, h = F.h, px = F.px, below = 0, wb = 0, above = 0, wa = 0, GX = 6, GY = 10, cell = wantMap ? new Uint32Array(GX * GY * 2) : null, hist = new Uint32Array(4096);
    for (var y = 0; y < h; y++) {
      var gy = Math.min(GY - 1, ((h - 1 - y) * GY / h) | 0);
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2], mn = r < g ? (r < b ? r : b) : (g < b ? g : b), mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
        var wh = mn > 225 && mx - mn < 18, isBelow = y < hz.yL + (hz.yR - hz.yL) * x / w;
        if (isBelow) { below++; if (wh) wb++; hist[(r >> 4) << 8 | (g >> 4) << 4 | (b >> 4)]++; } else { above++; if (wh) wa++; }
        if (cell && isBelow) { var ci = (gy * GX + ((x * GX / w) | 0)) * 2; cell[ci]++; if (wh) cell[ci + 1]++; }
      }
    }
    var out = { below: below, white: wb, share: below ? +(wb / below).toFixed(4) : 0, aboveShare: above ? +(wa / above).toFixed(4) : null };
    /* the single most common colour below the horizon (16 levels a channel): a frame that is mostly
       fog has one colour over most of the ground, whether or not that colour counts as "white" */
    var top = 0; for (var q2 = 1; q2 < 4096; q2++) if (hist[q2] > hist[top]) top = q2;
    out.flat = { rgb: [(top >> 8) * 16 + 8, ((top >> 4) & 15) * 16 + 8, (top & 15) * 16 + 8], share: below ? +(hist[top] / below).toFixed(4) : 0 };
    if (cell) { out.map = []; for (var ry = 0; ry < GY; ry++) { var s = ""; for (var cx = 0; cx < GX; cx++) { var n = cell[(ry * GX + cx) * 2], q = cell[(ry * GX + cx) * 2 + 1]; s += n ? String(Math.min(9, Math.floor(10 * q / n))) : "."; } out.map.push(s); } }
    return out;
  }
  var b64 = function (u8) { var s = "", n = u8.length; for (var i = 0; i < n; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(n, i + 0x8000))); return W.btoa(s); };
  function thumb(F) {   // half size, top row first, RGB
    var w = F.w, h = F.h, px = F.px, hw = w >> 1, hh = h >> 1, R = new Uint8Array(hw * hh * 3);
    for (var y = 0; y < hh; y++) for (var x = 0; x < hw; x++) { var a = ((h - 1 - 2 * y) * w + 2 * x) * 4, b = a - w * 4, d = (y * hw + x) * 3; for (var c = 0; c < 3; c++) R[d + c] = (px[a + c] + px[a + 4 + c] + px[b + c] + px[b + 4 + c]) >> 2; }
    return { w: hw, h: hh, rgb: b64(R) };
  }
  var norm = function (s) { return String(s || "").replace(/-?\d+(\.\d+)?/g, "#").replace(/#([,:x ]#)+/g, "#").slice(0, 40); };
  function bucketKey(o, m) {
    var anc = "", p = o.parent, d = 0; while (p && d++ < 6) { if (p.name) { anc = p.name; break; } p = p.parent; }
    var ud = o.userData || {}, tags = ["metro", "metroFar", "terrain", "worldSurface", "farLod", "treeImpostor", "roadPaint", "nonRectSurface"].filter(function (k) { return ud[k]; }).join("+");
    return norm(o.name) + "<" + norm(anc) + "|" + (m.type || "").replace("Mesh", "").replace("Material", "") + "|" + norm(m.name) + (tags ? "|" + tags : "") + (o.isInstancedMesh ? "|inst" : "");
  }
  var arrType = function (a) { if (!a) return null; var arr = a._cbzArr !== undefined ? a._cbzArr : a.array; return (arr ? arr.constructor.name.replace("Array", "") : "gpuOnly") + "/" + a.itemSize + (a.normalized ? "n" : ""); };
  /* every main-pass draw of one frame, grouped: who is on screen, with what material and vertex
     format. Same hook as the harness's S.drawnBy (three's renderBufferDirect; the shadow pass
     passes no scene), but this one keeps the OBJECTS, because the white reading has to hide each
     group in turn, and it renders without stepping the sim. */
  function captureDraws() {
    var r = C.renderer, orig = r.renderBufferDirect, B = {}, cam = C.camera, T = W.THREE, v = new T.Vector3();
    r.renderBufferDirect = function (camera, scene, geometry, material, object) {
      if (scene && object) try {
        var k = bucketKey(object, material), b = B[k] || (B[k] = { k: k, objs: [], seen: new Set(), draws: 0, tris: 0, dMin: 1e9, dMax: 0, mat: material, geo: geometry });
        b.draws++; b.tris += Math.round((geometry.index ? geometry.index.count : (geometry.attributes.position ? geometry.attributes.position.count : 0)) / 3) * (object.isInstancedMesh ? object.count : 1);
        if (!b.seen.has(object)) { b.seen.add(object); b.objs.push(object); v.setFromMatrixPosition(object.matrixWorld); var d = v.distanceTo(cam.position); if (d < b.dMin) b.dMin = d; if (d > b.dMax) b.dMax = d; }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
    try { C.renderFrame(); } finally { r.renderBufferDirect = orig; }
    return Object.keys(B).map(function (k) { return B[k]; });
  }
  function matFacts(b) {
    var m = b.mat, g = b.geo, ud = m.userData || {}, A = g.attributes || {}, c = m.color;
    return { type: m.type, name: m.name || undefined, color: c ? "#" + c.getHexString() : undefined, lum: c ? num(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) : undefined,
      map: !!m.map, mapCS: m.map ? m.map.colorSpace || "none" : undefined, vc: !!m.vertexColors, fog: m.fog !== false, fogScaled: !!ud._cbzFogScaled, haze: !!ud._cbzHaze,
      transparent: !!m.transparent || undefined, alphaTest: m.alphaTest || undefined, emissive: m.emissive && m.emissive.getHex() ? "#" + m.emissive.getHexString() : undefined,
      pos: arrType(A.position), col: arrType(A.color), idx: g.index ? arrType(g.index) : "none", attrs: Object.keys(A).join(",") };
  }
  /* one viewpoint: white share below the horizon, the same with the fog pushed away, and which
     drawn buckets own the white (each is hidden for one re-render: the white that goes is its) */
  function whiteAt(o) {
    o = o || {};
    var cam = C.camera, f = C.scene.fog, F = readFrame(), hz = horizon(cam, F.h), base = countWhite(F, hz, true), out = { base: base, horizon: { yL: num(hz.yL, 0), yR: num(hz.yR, 0), h: F.h } };
    if (o.shot !== false) out.shot = thumb(F);
    if (f) { var n0 = f.near, f0 = f.far; f.near = n0 * 40; f.far = f0 * 40; try { var nf = countWhite(readFrame(), hz, false); out.noFog = { share: nf.share, flat: nf.flat }; } finally { f.near = n0; f.far = f0; } }
    var B = captureDraws(), prior = function (b) { var m = b.mat, c = m.color, l = c ? 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b : 0; return b.tris * (m.isMeshBasicMaterial ? 4 : 1) * (l > 0.7 ? 2 : 1) * (/cloud|snow|plate|ground|surface|apron|lot|far|impostor|park|carve|site/i.test(b.k) ? 3 : 1); };
    B.sort(function (x, y) { return prior(y) - prior(x); });
    out.buckets = B.length; out.draws = B.reduce(function (s, b) { return s + b.draws; }, 0);
    var K = Math.min(B.length, o.maxK || 48), owners = [];
    for (var i = 0; i < K; i++) {
      var b = B[i], masks = b.objs.map(function (x) { return x.layers.mask; });
      b.objs.forEach(function (x) { x.layers.mask = 0; });
      var c2; try { c2 = countWhite(readFrame(), hz, false); } finally { b.objs.forEach(function (x, j) { x.layers.mask = masks[j]; }); }
      var gone = base.white - c2.white;
      if (Math.abs(gone) > base.below * 0.0005) owners.push({ k: b.k, whiteOwned: +(gone / Math.max(1, base.below)).toFixed(4), meshes: b.objs.length, draws: b.draws, tris: b.tris, d: Math.round(b.dMin) + "-" + Math.round(b.dMax), m: matFacts(b) });
    }
    owners.sort(function (x, y) { return y.whiteOwned - x.whiteOwned; });
    out.owners = owners.slice(0, o.top || 12); out.tested = K;
    out.unowned = +(base.share - owners.reduce(function (s, x) { return s + Math.max(0, x.whiteOwned); }, 0)).toFixed(4);
    C.renderFrame();
    return out;
  }
  function defaultViews(bl) {
    var c = cityCentre(bl), sw = C.speedway && isFinite(C.speedway.VX) ? { x: C.speedway.VX, z: C.speedway.VZ } : { x: c.x + 800, z: c.z + 400 };
    return [   // named after the owner's three iPhone shots
      { name: "alt250-speedway", x: sw.x - 620, z: sw.z + 140, y: 250, tx: sw.x, tz: sw.z },
      { name: "alt614-downtown", x: c.x - 380, z: c.z - 60, y: 614, tx: c.x + 600, tz: c.z + 80 },
      { name: "alt1286-city", x: c.x - 900, z: c.z + 500, y: 1286, tx: c.x + 400, tz: c.z - 200 },
    ];
  }
  async function scWhite(R, o) {
    if (!fnOf("renderFrame")) return { notStaged: "CBZ.renderFrame missing" };
    var B = await enterB2(R, o); if (B.err) return { notStaged: B.err };
    var bl = buildings(), views = o.views || defaultViews(bl), res = [];
    {
      for (var i = 0; i < views.length; i++) {
        var v = views[i], L = leg(B, v.x, v.z, v.tx, v.tz, v.y, o.viewSpeed || 120), n = o.settle || 120;
        R.phase("white-settle:" + v.name);
        /* hold the spot: the craft is put back each frame, so the world streams and culls around ONE eye */
        R.step(n, function () { rail(B.craft, L, 0); });
        if (!flying(B.craft)) { res.push({ name: v.name, notStaged: "the aircraft was lost while settling" }); break; }
        var w = whiteAt(o); w.name = v.name; w.eye = { x: num(C.camera.position.x, 0), y: num(C.camera.position.y, 0), z: num(C.camera.position.z, 0) }; w.look = lookNow();
        res.push(w);
      }
    }
    return { views: res, howToRead: "base.share = near-white pixels below the horizon; base.flat = the one most common colour there and its share (a fogged-out frame is one colour); noFog = both again with the fog pushed 40x away (white that stays is material, not fog); owners = drawn groups whose removal took that share of white away" };
  }

  /* ------------------------------------------------------------ B-2 run */
  async function scB2(R, o) {
    var need = ["strategicBombHold", "strategicBombDrop", "strategicPayloadSelect", "strategicBombRunState"].filter(function (n) { return !fnOf(n); });
    if (need.length) return { notStaged: "missing " + need.join(", ") };
    var B = await enterB2(R, o); if (B.err) return { notStaged: B.err };
    var craft = B.craft, bl = buildings(), c = cityCentre(bl), top = bl.reduce(function (m, b) { return Math.max(m, b.y1); }, 0);
    var y = Math.max(o.alt || 320, top + 80), v = o.speed || 170, half = o.half || 900, t = 0, info = { alt: num(y, 0), speed: v, centre: { x: num(c.x, 0), z: num(c.z, 0) }, salvos: [] };
    var L = leg(B, c.x - half, c.z, c.x + half, c.z, y, v), fly = function () { rail(craft, L, t); t += DT; };
    var run = function () { return tryCall("strategicBombRunState").v || {}; };
    R.phase("b2-cruise"); R.step(o.cruise == null ? 90 : o.cruise, fly);
    var salvos = o.salvos == null ? 2 : o.salvos;
    for (var s = 0; s < salvos && flying(craft); s++) {
      if (s > 0) { craft.bombAmmo = 16; R.note("bomb bay refilled between salvos (craft.bombAmmo = 16)"); }
      if (t * v > 2 * half - 600) { t = 0; R.note("rail restarted at the west end for the next salvo"); }
      C.strategicPayloadSelect("bomb");
      var d0 = run().dropped || 0, a0 = craft.bombAmmo;
      R.phase("b2-salvo-" + (s + 1));
      C.strategicBombHold(true);                                // the touch button held: 0.4 s, then the carpet
      var st = R.step(o.holdFrames || 320, fly, function () { return !(craft.bombAmmo > 0) && !run().active; });
      C.strategicBombHold(false);
      info.salvos.push({ ammoBefore: a0, ammoAfter: craft.bombAmmo, frames: st.stopped || st.n, inAir: run().inAir, cap: run().cap });
    }
    if (salvos > 0) { R.phase("b2-impacts"); var quiet = 0; R.step(o.impactFrames || 900, fly, function () { quiet = run().inAir > 0 ? 0 : quiet + 1; return quiet > (o.quietFrames || 180); }); }
    if (o.jdam !== false && flying(craft)) {
      R.phase("b2-jdam"); C.strategicPayloadSelect("jdam"); var jd = 0;
      R.step(o.jdamFrames || 420, function (i) { fly(); if (i % 40 === 0 && jd < 4) { var r = tryCall("strategicBombDrop"); if (r.v) jd++; } });
      info.jdams = jd;
    }
    if (o.nuke !== false && flying(craft)) info.nuke = nukeFrom(R, o, craft, fly);
    info.flyingAtEnd = flying(craft); info.wanted = C.game.wanted; info.stores = tryCall("strategicStores").v || null;
    return { b2: info };
  }
  function nukeFrom(R, o, craft, fly) {
    var st = function () { return tryCall("strategicState").v || {}; }, n0 = st().nukeCount || 0, w0 = tryCall("impact.waveCount").v || 0, out = {};
    C.strategicPayloadSelect("nuke");
    R.phase("nuke-release");
    var rel = tryCall("strategicBombDrop"); out.released = !!rel.v;
    if (!rel.v) { out.notStaged = "strategicBombDrop refused the nuke (bay empty, too low, or cooling down); nukes left " + craft.nukeAmmo; return out; }
    R.step(30, fly);
    var went = function () { var s = st(); return (s.nukeCount || 0) > n0 || s.nukeActive || (tryCall("impact.waveCount").v || 0) > w0 || C.game.wanted >= 5; };
    R.phase("nuke-fall (sim only, no render)");
    var f = R.step(o.fallFrames || 5400, fly, went, true);
    out.fallFrames = f.stopped || f.n; out.detonated = !!f.stopped;
    if (!f.stopped) { out.notStaged = "no detonation seen in " + out.fallFrames + " sim frames"; return out; }
    out.detonationStepMs = num(f.row.ms);
    R.phase("nuke-aftermath");
    var calm = 0; var a = R.step(o.afterFrames || 600, fly, function () { var d = tryCall("structure.debug").v || {}; calm = (tryCall("impact.waveCount").v || 0) + (d.collapsing || 0) + (d.queued || 0) > 0 ? 0 : calm + 1; return calm > 120; });
    out.afterFrames = a.stopped || a.n; out.settled = !!a.stopped;
    return out;
  }
  async function scNuke(R, o) { var p = {}; for (var k in o) p[k] = o[k]; p.salvos = 0; p.jdam = false; p.nuke = true; if (p.cruise == null) p.cruise = 30; return scB2(R, p); }

  /* ---------------------------------------------------------------- car */
  function laneScore(x0, z0, nx, nz, D) {   // colliders near the run-up, wall end excluded
    var n = 0; if (!fnOf("queryCollidersNear")) return 0;
    for (var d = 5; d <= D; d += 5) { try { var out = [], r = C.queryCollidersNear(x0 + nx * d, z0 + nz * d, 1.8, out); n += (Array.isArray(r) ? r : out).length; } catch (e) {} }
    return n;
  }
  async function scCar(R, o) {
    var P = C.player;
    if (P._aircraft || (fnOf("cityArmorActive") && C.cityArmorActive())) return { notStaged: "the player is in an aircraft or a tank; reload the world first" };
    if (!fnOf("cityEnterVehicle") || !C.cityCars) return { notStaged: "CBZ.cityEnterVehicle / CBZ.cityCars missing" };
    R.phase("car-settle"); if (!P._vehicle) placeAt(R, o.spot); R.step(o.settle == null ? 45 : o.settle, alive);
    var bl = buildings().filter(function (b) { return b.y1 - b.y0 >= 6; }), px = P.pos.x, pz = P.pos.z, D = o.runUp || 32, best = null;
    bl.sort(function (a, b) { return Math.hypot(a.cx - px, a.cz - pz) - Math.hypot(b.cx - px, b.cz - pz); });
    for (var i = 0; i < Math.min(10, bl.length); i++) { var b = bl[i], faces = [[1, 0, b.hw], [-1, 0, b.hw], [0, 1, b.hd], [0, -1, b.hd]];
      for (var k = 0; k < 4; k++) { var nx = faces[k][0], nz = faces[k][1], fx = b.cx + nx * faces[k][2], fz = b.cz + nz * faces[k][2], sc = laneScore(fx, fz, nx, nz, D) + i * 0.5; if (!best || sc < best.sc) best = { sc: sc, fx: fx, fz: fz, nx: nx, nz: nz, b: b }; } }
    if (!best) return { notStaged: "no real building record found (CBZ.airspace.records / CBZ.structure.allLots empty)" };
    var car = P._vehicle || null;
    if (!car) {
      var bd = 1e9; C.cityCars.forEach(function (c) { if (c.dead || c._husk || c.player || !c.group || c._proxy) return; var d = Math.hypot(c.pos.x - px, c.pos.z - pz); if (d < bd) { bd = d; car = c; } });
      if (!car) return { notStaged: "no live car to steal (" + C.cityCars.length + " records)" };
      R.phase("car-steal");
      var ok = tryCall("cityEnterVehicle", [car, { instant: true }]);
      R.step(4, alive);
      if (!ok.v || P._vehicle !== car) return { notStaged: "cityEnterVehicle did not seat the player (" + (ok.err || "returned " + ok.v) + ")" };
    }
    /* which way does this car's heading point? drive it a few frames and look */
    var k2 = C.keys || (C.keys = {}), v0 = o.v || 36, x0 = car.pos.x, z0 = car.pos.z, h0 = car.heading;
    R.phase("car-calibrate"); R.step(8, function () { alive(); k2.w = true; car.v = 8; car.heading = h0; });
    var mx = car.pos.x - x0, mz = car.pos.z - z0, mm = Math.hypot(mx, mz), off = 0;
    if (mm > 0.3) off = wrap(Math.atan2(mx / mm, mz / mm) - h0); else R.note("car calibration: the car did not move; assuming forward = (sin h, cos h)");
    var hw = wrap(Math.atan2(-best.nx, -best.nz) - off), sx = best.fx + best.nx * D, sz = best.fz + best.nz * D;
    car.pos.x = sx; car.pos.z = sz; car.heading = hw; car.vx = car.vz = 0;
    try { var gy = C.floorAt(sx, sz, car.pos.y + 2); if (typeof gy === "number" && isFinite(gy)) car.pos.y = gy; } catch (e) {}
    R.note("stolen car moved to a " + D + " m run-up and held at " + v0 + " m/s until the wall");
    var hit = false, hitRow = null, info = { v: v0, lane: num(best.sc, 1), wall: { x: num(best.fx, 0), z: num(best.fz, 0), h: num(best.b.y1 - best.b.y0, 0) } };
    R.phase("car-run");
    R.step(o.runFrames || 240, function () { alive(); k2.w = true; k2.s = k2.a = k2.d = false; car.v = v0; car.heading = hw; },
      function (row) { if ((car._crash && car._crash.n > 0) || car.dead || P._vehicle !== car || Math.abs(car.v) < v0 * 0.5) { hit = true; hitRow = row; return true; } return false; });
    keysOff();
    info.hit = hit; info.impactStepMs = hitRow ? num(hitRow.ms) : null; info.impactTop = hitRow ? hitRow.top : null;
    info.distToWall = num((car.pos.x - best.fx) * best.nx + (car.pos.z - best.fz) * best.nz, 1); info.wallIn = num(car._crash && car._crash.vIn, 1);
    R.phase("car-aftermath"); R.step(o.afterFrames || 240);
    info.engineHp = num(car.engineHp, 0); info.onFire = !!car._onFire; info.playerDead = !!P.dead; info.playerHp = num(P.hp, 0); info.stillDriving = P._vehicle === car;
    if (!hit) info.notStaged = "the car never met a wall in " + (o.runFrames || 240) + " frames (still " + info.distToWall + " m out)";
    return { car: info };
  }

  /* --------------------------------------------------------------- tank */
  async function scTank(R, o) {
    var P = C.player;
    if (P._aircraft || P._vehicle) return { notStaged: "the player is in an aircraft or a car; reload the world first" };
    var need = ["citySpawnMilitaryUnit", "cityArmorFire", "cityAddParkedCar"].filter(function (n) { return !fnOf(n); });
    if (need.length || !(fnOf("cityBoardMilitaryVehicle") || fnOf("cityDriveArmor"))) return { notStaged: "missing " + need.concat(["board/drive"]).join(", ") };
    var rec = fnOf("cityArmorActive") && C.cityArmorActive() ? tryCall("cityArmorRec").v : null, k = C.keys || (C.keys = {});
    if (!rec) {
      R.phase("tank-settle"); placeAt(R, o.spot); R.step(o.settle == null ? 45 : o.settle, alive);
      R.phase("tank-spawn");
      var got = null, t0 = now(), x = P.pos.x + 7, z = P.pos.z, called = 0;
      while (!got && now() - t0 < (o.waitS || 30) * 1000) {
        if (!called || (fnOf("milModels.has") && C.milModels.has("m1_abrams") && called < 2)) { called++; var r = tryCall("citySpawnMilitaryUnit", ["m1_abrams", x, z, 0, { name: "probe tank", onReady: function (q) { got = got || q; } }]); if (r.v && r.v.group) got = r.v; if (r.err) R.note("citySpawnMilitaryUnit threw: " + r.err); }
        if (got) break; R.step(2, alive); await sleep(60);
      }
      if (!got) return { notStaged: "the Abrams never appeared in " + (o.waitS || 30) + " s (model loaded: " + (fnOf("milModels.has") ? C.milModels.has("m1_abrams") : "?") + ")" };
      var b = tryCall("cityBoardMilitaryVehicle", [got]);
      if (!(fnOf("cityArmorActive") && C.cityArmorActive())) { tryCall("cityDriveArmor", [got]); R.note("cityBoardMilitaryVehicle did not seat the player (" + (b.err || b.v) + "); used cityDriveArmor"); }
      R.step(4, alive);
      if (!(fnOf("cityArmorActive") && C.cityArmorActive())) return { notStaged: "neither cityBoardMilitaryVehicle nor cityDriveArmor put the player in the tank" };
      rec = tryCall("cityArmorRec").v || got;
    }
    var pos = function () { return rec.pos || rec.group.position; }, p0 = { x: pos().x, z: pos().z };
    R.phase("tank-calibrate"); R.step(45, function () { alive(); k.w = true; }); keysOff(); R.step(30, alive);
    var fx = pos().x - p0.x, fz = pos().z - p0.z, fm = Math.hypot(fx, fz);
    if (fm < 0.5) return { notStaged: "the tank did not move with W held for 45 frames (moved " + num(fm) + " m)" };
    fx /= fm; fz /= fm;
    var info = { forward: [num(fx), num(fz)], shots: [], targets: 0, row: 0 }, park = function (d, side, hd) { var r2 = tryCall("cityAddParkedCar", [pos().x + fx * d - fz * side, pos().z + fz * d + fx * side, hd, {}]); return r2.v || null; };
    var hdg = Math.atan2(fx, fz), tg = [park(46, 0, hdg + 1.57), park(54, 2.5, hdg), park(62, -2.5, hdg + 1.57), park(70, 0, hdg)].filter(Boolean), movers = tg.slice(2);
    info.targets = tg.length; if (!tg.length) R.note("cityAddParkedCar placed no gun targets (water or keep-out?): the shells burst on what is ahead");
    if (movers.length) R.note("two gun targets are moved along the line of fire at 6 m/s by the probe (kinematic, not AI traffic)");
    var drift = function () { alive(); movers.forEach(function (c) { if (c && !c.dead && c.pos) { c.pos.x += fx * 6 * DT; c.pos.z += fz * 6 * DT; c.v = 6; } }); };
    R.phase("tank-gun");
    for (var s = 0; s < (o.shots == null ? 4 : o.shots); s++) {
      R.step(45, drift);                                       // 0.5 s for the red lock
      rec.fireCD = 0; var f = tryCall("cityArmorFire"); info.shots.push(f.v === undefined ? (f.err || "missing") : !!f.v);
      R.step(o.shotFrames || 80, drift);
    }
    R.note("the gun's cool-down was cleared between shots (rec.fireCD = 0; the real one is 6.7 s)");
    R.phase("tank-cookoff"); R.step(o.cookFrames || 150, alive);
    var rowCars = []; for (var i = 0; i < (o.rowCars || 6); i++) { var c = park(12 + i * 6, 0, hdg + 1.57); if (c) rowCars.push(c); }
    info.row = rowCars.length;
    R.phase("tank-crush"); R.step(o.crushFrames || 360, function () { alive(); k.w = true; }); keysOff();
    R.phase("tank-aftermath"); R.step(o.afterFrames || 180, alive);
    info.moved = num(Math.hypot(pos().x - p0.x, pos().z - p0.z), 1); info.rowDead = rowCars.filter(function (c2) { return c2.dead || c2._husk || (c2._parts && c2._parts.press); }).length;
    info.targetsDead = tg.filter(function (c3) { return c3.dead || c3._husk || c3._onFire; }).length; info.missiles = tryCall("cityMissileStats").v || null;
    return { tank: info };
  }

  /* -------------------------------------------------------------- plane */
  async function scPlane(R, o) {
    var B = await enterB2(R, o); if (B.err) return { notStaged: B.err };
    var craft = B.craft, bl = buildings().filter(function (b) { return b.y1 - b.y0 > 20; });
    if (!bl.length) return { notStaged: "no building over 20 m in the records" };
    bl.sort(function (a, b) { return (b.y1 - b.y0) - (a.y1 - a.y0); });
    var b = bl[0], y = b.y0 + (b.y1 - b.y0) * (o.heightFrac || 0.6), v = o.speed || 150, out = o.runUp || 700, t = 0;
    var L = leg(B, b.cx - b.hw - out, b.cz, b.cx, b.cz, y, v), info = { target: { x: num(b.cx, 0), z: num(b.cz, 0), h: num(b.y1 - b.y0, 0) }, y: num(y, 0), speed: v };
    R.note("the aircraft is flown on a rail toward the west face of the tallest real building; whatever it strikes first is the crash, and the pilot takes the game's own crash damage");
    var hitRow = null;
    R.phase("plane-approach");
    var a = R.step(o.runFrames || Math.ceil(out / v * 60) + 120, function () { if (flying(craft)) { rail(craft, L, t); t += DT; C.player.hp = Math.max(C.player.hp || 0, 1); } }, function (row) { if (!flying(craft)) { hitRow = row; return true; } return false; });
    info.crashed = !!a.stopped; info.at = { x: num(craft.pos.x, 0), y: num(craft.pos.y, 0), z: num(craft.pos.z, 0) }; info.impactStepMs = hitRow ? num(hitRow.ms) : null; info.impactTop = hitRow ? hitRow.top : null;
    if (!a.stopped) { info.notStaged = "the aircraft flew " + num(t * v, 0) + " m without striking anything (target record may be stale)"; return { plane: info }; }
    R.phase("plane-aftermath");
    var calm = 0; var f = R.step(o.afterFrames || 600, null, function () { var d = tryCall("structure.debug").v || {}, c = tryCall("collapse.debug").v || {}; calm = (d.collapsing || 0) + (d.queued || 0) + ((c.jobs && c.jobs.length) || 0) > 0 ? 0 : calm + 1; return calm > 150; });
    info.afterFrames = f.stopped || f.n; info.playerDead = !!C.player.dead; info.state = C.game.state; info.wanted = C.game.wanted;
    return { plane: info };
  }

  /* ---------------------------------------------------------------- run */
  var SC = { white: scWhite, b2: scB2, nuke: scNuke, car: scCar, tank: scTank, plane: scPlane };
  async function run(name, opts) {
    opts = opts || {};
    if (name === "pools") { var miss = {}, pl = readPools(miss); return { ok: true, look: lookNow(), pools: pl, poolsMissing: Object.keys(miss) }; }   // read-only
    if (!SC[name]) return { ok: false, error: "unknown scenario '" + name + "'", scenarios: Object.keys(SC).concat(["pools"]) };
    var bad = preflight(); if (bad) return { ok: false, scenario: name, notStaged: bad };
    var R = new Recorder(opts), locked = C.qualityLocked, t0 = now(), extra, pose0 = S ? S.pose : null;
    if (S && S.pose) { S.pose = null; R.note("the harness's posed camera was cleared for the run: every frame is seen through the game's own camera"); }
    R.note("the player's hp is topped up before each staged frame (not during the plane's crash)");
    if (!opts.govern) { C.qualityLocked = true; R.note("quality governor locked for the run (pixel ratio " + R.look0.pixelRatio + ", tier " + R.look0.tier + ")"); }
    try { extra = await SC[name](R, opts); }
    catch (e) { extra = { threw: String(e && e.stack || e).slice(0, 600) }; }
    finally { C.qualityLocked = locked; keysOff(); if (S) S.pose = pose0; try { if (fnOf("strategicBombHold")) C.strategicBombHold(false); } catch (e2) {} }
    var out = R.report(extra); out.scenario = name; out.wallS = num((now() - t0) / 1000, 1);
    if (extra && (extra.notStaged || extra.threw)) out.ok = false;
    return out;
  }
  W.__phoneProbe = { run: run, scenarios: Object.keys(SC).concat(["pools"]), version: 1,
    _t: { summarize: summarize, quant: quant, countWhite: countWhite, thumb: thumb, norm: norm, wrap: wrap, Recorder: Recorder, horizon: horizon } };
})();
/* the eval's value: run what tools/phone-probe.mjs asked for, else say what is loaded */
(function () { var W = typeof window !== "undefined" ? window : globalThis, a = W.__phoneProbeArgs; W.__phoneProbeArgs = null; return a && a.scenario ? W.__phoneProbe.run(a.scenario, a.opts || {}) : { installed: true, scenarios: W.__phoneProbe.scenarios }; })()
