/* step-bench.cjs: A HUNDRED PEOPLE IN A STREET, WITHOUT A PAGE, IN CHROME'S ENGINE OR IN THE IPHONE'S.

   What a step costs, updater by updater, with the game's own files: city/peds.js, the bodies,
   gait, walls, ways, fights, falls, guns, contact, faces, the instancer. A few seconds a run.
   One file, no page, nothing to install. From the root of a worktree:

     node tools/step-bench.cjs street
     node tools/step-bench.cjs storm steps=300
     JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
     $JSC tools/step-bench.cjs -- storm steps=300        Safari's engine: what an iPhone runs

   scene    street: a hundred people walk, talk, go in and out of twenty-two houses
            storm:  a fifth of them hold guns, three fifths go at them, the rest run
   steps=150          steps counted, after forty to warm up (1/30 s each)
   root=/other/tree   the files of another worktree: old against new, in turns, three times each
   more="src/a.js …"  these files too, after the others (their updaters are timed with the rest)
   files="src/a.js …" these files instead of the list below
   run=my.js          evaluated before the first step with { CBZ, THREE, peds, step }: your own case.
                      What it returns is printed; step() makes one step
   still=1            a clock that stands still between steps: two versions that mean to do the same
                      then print the same `where` (places, states, leg angles of all, every tenth step)
   turn=6             the camera turns so many degrees a step
   load=1             nothing but the timing of the steps themselves (no updater by updater)
   shapes=1           Node only, with --allow-natives-syntax: how many different records there are among
                      the hundred, which is most of what a record costs to read (character.js Rig)
   prof=1             Safari's engine only: the dearest functions by their own time, sampled in the steps

   The numbers move with whatever else the Mac does: compare in turns, never one run with
   one run. What is not here: the drawing, and every file that is not in the list. */
(function () {
  "use strict";
  const G = globalThis, NODE = typeof process !== "undefined" && !!(process.versions && process.versions.node);
  const words = NODE ? process.argv.slice(2) : Array.from(G.arguments || []);
  const O = { steps: 150 }; let scene = "street";
  for (const w of words) { const i = w.indexOf("="); if (i > 0) O[w.slice(0, i)] = w.slice(i + 1); else scene = w; }
  const say = NODE ? console.log.bind(console) : print, N = +O.steps;
  const read = NODE ? (f) => require("fs").readFileSync(f, "utf8") : readFile;
  const real = NODE ? () => Number(process.hrtime.bigint()) / 1e6 : () => preciseTime() * 1000, T0 = real();
  let still = 0; const now = O.still ? () => still : () => real() - T0;

  /* ---- as much of a browser as the files ask for while they load ---- */
  const any = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === "data" ? new Uint8ClampedArray(4 * 512 * 512) : k === "width" || k === "height" ? 64 : any(), apply: () => any(), set: () => true });
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, setAttribute() {}, getContext: () => any(), width: 64, height: 64, querySelector: () => null, remove() {} });
  G.self = G.window = G;
  Object.assign(G, { document: { createElement: el, createElementNS: el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: el(), head: el(), documentElement: el(), readyState: "complete" },
    location: { search: "", href: "", hostname: "x" }, addEventListener() {}, requestAnimationFrame: () => 0, localStorage: { getItem: () => null, setItem() {} }, innerWidth: 390, innerHeight: 760, devicePixelRatio: 2, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  try { if (!G.navigator) G.navigator = { userAgent: "x" }; } catch (e) {}
  for (const k of ["setTimeout", "setInterval"]) G[k] = () => 0;
  for (const k of ["TextDecoder", "TextEncoder", "AbortController", "Blob", "URL"]) if (!G[k]) G[k] = class { decode() { return ""; } encode() { return new Uint8Array(0); } };
  if (NODE) performance.now = now; else G.performance = { now: now };
  const errs = {}, err = (...a) => { const k = a.map((x) => x && x.stack ? String(x) : String(x)).join(" ").slice(0, 150); errs[k] = (errs[k] || 0) + 1; };
  G.console = { log: err, error: err, warn() {}, info() {}, debug() {} };

  /* ---- the game, as far as a body needs it ---- */
  const LIST = O.files || "src/core/seed.js src/core/matrixskip.js src/core/sight.js src/world/materials.js src/systems/fphands.js src/entities/footwear.js src/entities/character.js src/entities/headwear.js src/systems/physics.js src/systems/solidground.js src/systems/spatialgrid.js src/systems/navgrid.js src/entities/moves.js src/entities/gait.js src/entities/poses.js src/entities/meleeposes.js src/entities/moves_posture.js src/systems/bodymove.js src/systems/bodyfall.js src/systems/combat_iq.js src/systems/vitals.js src/systems/grapple.js src/systems/humancontact.js src/systems/verbs.js src/systems/verbs_strike.js src/systems/actorweapons.js src/systems/holsterprops.js src/core/heldpack.js src/systems/actorcollide.js src/systems/facial.js src/city/economy.js src/city/clothes.js src/city/outfits.js src/city/brain_city.js src/city/citynav.js src/city/peds.js src/city/pednav.js src/city/drinking.js src/city/ragdoll.js src/entities/pedinstance.js src/systems/reactions.js";
  const root = O.root ? O.root.replace(/\/?$/, "/") : "";
  const load = (f) => { try { (0, eval)(read(root + f) + "\n//# sourceURL=" + f); } catch (e) { err("(loading " + f + ")", e); } };
  G.CBZ = {}; load("src/vendor/three.r187.js"); load("src/config.js"); const C = G.CBZ, T = G.THREE;
  C.game = { mode: "city", state: "playing", wanted: 0, elapsed: 0, cash: 0 }; C.deviceClass = "phone"; C.isMobileDevice = true; C.qualityLevel = 0; C.now = 1000; C._matrixOwnStamp = 1; C.afterBoot = () => {};
  C.scene = new T.Scene(); C.camera = new T.PerspectiveCamera(60, 0.5, 0.2, 1400); C.cam = { yaw: 0, pitch: 0 }; C.renderer = { info: { memory: {}, render: {} }, shadowMap: {}, properties: new WeakMap() };
  C.player = { pos: new T.Vector3(0, 0, 0), group: new T.Group(), hp: 100, speed: 0 }; C.colliders = []; C.platforms = []; C.losBlockers = []; C.updaters = []; C.always = []; C.keys = {}; C.el = {};
  C.onUpdate = (o, f) => { C.updaters.push({ order: o, fn: f }); }; C.onAlways = (o, f) => { C.always.push({ order: o, fn: f }); }; C.onThird = C.onThirdDriving = C.onUpdateSorted = C.onUpdate;
  const land = { root: new T.Group(), lots: [], shopLots: [], homeLots: [], roads: [], groundHeightAt: () => 0, minX: -400, maxX: 400, minZ: -400, maxZ: 400, center: { x: 0, z: 0 }, spawn: { x: 0, z: 0 }, clampToCity() {}, districtAt: () => null, vendorSpots: [], sidewalks: [],
    randomSidewalkPoint: () => ({ x: (Math.random() - 0.5) * 160, z: (Math.random() - 0.5) * 160 }) };
  C.city = { arena: land, built: true, note() {}, addCash() {}, addRespect() {} }; C.scene.add(land.root);
  // (systems/physics.js wants the player's body when it loads)
  const him = () => { C.playerChar = C.makeCharacter({ build: "m", torso: 0x334455, arms: 0x334455, legs: 0x222222, shoes: 0x111111, skin: 0xc08a60, hair: 0x202020 }); C.player.group = C.playerChar.group; land.root.add(C.playerChar.group); };
  for (const f of (LIST + " " + (O.more || "")).split(/\s+/).filter(Boolean)) { const a = C.updaters.length, b = C.always.length; load(f); if (/headwear/.test(f)) him(); for (const u of C.updaters.slice(a).concat(C.always.slice(b))) u.source = f; }

  /* ---- the street: two rows of houses with a door, an inner wall and shelves; and who is in it ---- */
  let seed = 7; const dice = Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const wall = (x0, x1, z0, z1, h) => { const m = new T.Mesh(new T.BoxGeometry(x1 - x0, h || 6, z1 - z0), new T.MeshBasicMaterial()); m.position.set((x0 + x1) / 2, (h || 6) / 2, (z0 + z1) / 2); land.root.add(m); C.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: 0, y1: h || 6, ref: m }); C.losBlockers.push(m); };
  for (let k = -5; k <= 5; k++) for (const s of [-1, 1]) {
    const x0 = k * 22 - 9, x1 = k * 22 + 9, a = Math.min(s * 9, s * 23), b = Math.max(s * 9, s * 23);
    wall(x0, x0 + 0.3, a, b); wall(x1 - 0.3, x1, a, b); wall(x0, x1, s * 23 - 0.15, s * 23 + 0.15); wall(x0, k * 22 - 1.2, s * 9 - 0.15, s * 9 + 0.15); wall(k * 22 + 1.2, x1, s * 9 - 0.15, s * 9 + 0.15); wall(x0 + 3, x0 + 3.2, a + 4, b - 2);
    for (let q = 0; q < 6; q++) wall(x0 + 1 + q * 2.6, x0 + 2 + q * 2.6, s * 17, s * 17 + 0.7, 1);
  }
  land.root.updateMatrixWorld(true);
  const peds = [], place = (n, r0, r1, inside) => { for (let i = 0; i < n; i++) {
    let x, z, t = 0; do { if (inside) { x = Math.round((dice() - 0.5) * 10) * 22 + (dice() - 0.5) * 15; z = (dice() < 0.5 ? -1 : 1) * (10.5 + dice() * 11); } else { x = (dice() - 0.5) * 2 * r1; z = (dice() - 0.5) * 15; } } while (++t < 400 && (Math.hypot(x, z) < r0 || Math.hypot(x, z) > r1));
    const p = C.cityMakePed(x, z, dice, {}); land.root.add(p.group); C.cityPeds.push(p); p.target.set((dice() - 0.5) * 160, 0, (dice() - 0.5) * 13); p.state = "walk"; peds.push(p); } };
  if (C.cityMakePed) { place(18, 3, 20); place(7, 3, 20, true); place(20, 20, 50); place(15, 20, 50, true); place(20, 50, 115); place(20, 50, 115, true); }
  if (scene === "storm") {
    peds.forEach((p, i) => { if (i % 5 === 0) { p.armed = true; p.weapon = "Pistol"; p.ammo = 99; p.guard = { x: p.pos.x, z: p.pos.z }; } });
    const guards = peds.filter((p) => p.guard), nearest = (p) => { let b = null, d = 1e9; for (const q of guards) { const e = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z); if (e < d) { d = e; b = q; } } return b; };
    peds.forEach((p, i) => { p.hp = p.maxHp = 1e6; if (p.guard) { p.rage = peds[(i + 2) % peds.length]; p.state = "fight"; } else if (i % 5 < 3) { p._stormer = true; p.rage = nearest(p); p.state = "fight"; p.aggr = 0.9; } else { p.alarmed = 9; p.fear = 6; p.state = "flee"; } });
  }
  const P = C.player, look = (deg) => { const a = deg * Math.PI / 180; C.camera.lookAt(-6 + Math.cos(a) * 20, 1.4, Math.sin(a) * 20); C.camera.updateMatrixWorld(true); }; P.heading = 0; C.camera.position.set(-6, 2.4, 0); look(0);

  /* ---- the steps ---- */
  const sorted = (L, k) => L.map((u, i) => ({ u: u, i: i, k: k })).sort((a, b) => a.u.order - b.u.order || a.i - b.i);
  let ALL = [], cost = [], most = [], done = 0; const whole = [], order = () => { ALL = sorted(C.updaters, "").concat(sorted(C.always, "always ")); cost = ALL.map(() => 0); most = ALL.map(() => 0); }; order();
  let where = 5381; const mark = (s) => { for (let i = 0; i < s.length; i++) where = (Math.imul(where, 33) ^ s.charCodeAt(i)) >>> 0; };
  const step = (dt) => {
    dt = dt || 1 / 30; C.now += dt * 1000; still += dt * 1000; C._matrixOwnStamp++; C.game.elapsed += dt; if (O.turn) look(done * +O.turn);
    if (ALL.length !== C.updaters.length + C.always.length) order();
    const a = real(); let t = a;
    for (let i = 0; i < ALL.length; i++) { try { ALL[i].u.fn(dt); } catch (e) { err("@" + ALL[i].u.order, e, String(e.stack).split("\n")[1] || ""); } if (!O.load) { const q = real(), d = q - t; cost[i] += d; if (d > most[i]) most[i] = d; t = q; } }
    whole.push(real() - a);
    if (done++ % 10 === 0) for (const p of peds) mark([p.pos.x, p.pos.y, p.pos.z].map((v) => v.toFixed(4)).join() + p.state + (p.char && p.char.parts.ll ? p.char.parts.ll.rotation.x.toFixed(4) : ""));
  };
  if (O.run) { const r = new Function("CBZ", "THREE", "peds", "step", "say", read(O.run))(C, T, peds, step, say); if (r !== undefined) say(typeof r === "string" ? r : JSON.stringify(r)); }
  for (let i = 0; i < 40; i++) step();
  cost.fill(0); most.fill(0); whole.length = 0; if (O.prof && G.startSamplingProfiler) startSamplingProfiler();
  for (let i = 0; i < N; i++) step();
  const tr = O.prof && G.samplingProfilerStackTraces ? samplingProfilerStackTraces().traces : null;

  /* ---- what it came to ---- */
  const med = whole.slice().sort((a, b) => a - b), f2 = (v) => v.toFixed(2), states = {}; for (const p of peds) states[p.state] = (states[p.state] || 0) + 1;
  say(scene + (O.root ? " of " + O.root : "") + ", " + peds.length + " people, " + N + " steps in " + (NODE ? "V8 (Chrome)" : "JavaScriptCore (Safari)") + ": a step " + f2(med[N >> 1]) + " ms in the middle, " + f2(whole.reduce((a, b) => a + b, 0) / N) + " on average, " + f2(med[Math.floor(N * 0.95)]) + " one in twenty");
  if (!O.load) say(ALL.map((e, i) => [cost[i] / N, most[i], e]).filter((q) => q[0] > 0.02).sort((a, b) => b[0] - a[0]).slice(0, 24).map((q) => f2(q[0]).padStart(7) + " ms, at most " + f2(q[1]).padStart(6) + "   " + q[2].k + "@" + q[2].u.order + "  " + (q[2].u.source || "")).join("\n"));
  say("where " + where.toString(16) + "  " + JSON.stringify(states) + (Object.keys(errs).length ? "\nerrors " + JSON.stringify(errs).slice(0, 900) : ""));
  if (O.shapes && NODE) { const fast = new Function("o", "return %HasFastProperties(o)"), same = new Function("a", "b", "return %HaveSameMap(a,b)"), kinds = (L) => { const K = []; for (const o of L) if (!K.some((k) => same(k, o))) K.push(o); return K.length + " kinds of record among " + L.length + ", " + L.filter(fast).length + " of them fast, up to " + Math.max(...L.map((o) => Object.keys(o).length)) + " fields"; }; say("people: " + kinds(peds) + "\nbodies: " + kinds(peds.map((p) => p.char).filter(Boolean))); }
  if (tr) { const own = {}; let n = 0; for (const t of tr) { const f = t.frames[0]; if (!f) continue; n++; const k = f.name || "(no name)"; own[k] = (own[k] || 0) + 1; } say(n + " samples\n" + Object.entries(own).sort((a, b) => b[1] - a[1]).slice(0, 40).map((e) => (e[1] / n * 100).toFixed(1).padStart(6) + "%  " + e[0]).join("\n")); }
})();
