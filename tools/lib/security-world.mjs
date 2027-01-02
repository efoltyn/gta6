/* ============================================================
   tools/lib/security-world.mjs — THE ESTATE, A PLAYER, A CAMERA, AND EVERY
   GUARD, IN PLAIN NODE. No browser, no city boot: about ten seconds.

   The real estate (city/govcomplex.js, buildings.js, interior_programs.js:
   every wall, stair and door of the Mansion and the West Wing), the real
   movers and rules a guard lives by (entities/moves.js, systems/physics.js,
   navgrid.js, stairs.js, bodydoors.js, leave.js, config.js's appear/vanish
   contract, city/pednav.js, garrison.js, roadrules.js, roadgraph.js), and the
   real protection.js, brain_protection.js, motorcade.js, president_office.js.

   What is a STAND-IN, and says so here:
     · city/peds.js: cityMakePed, the mover (moveOrder / target / nav through
       CBZ.moves, the collider, the feet) and its drawing rules (minted hidden
       while playing; the 95.5 reveal; renderImportant; the drawn band), copied
       rule for rule, no brain and no guns: a man told to fight stands.
     · cars: a body with a pose. cityRouteDrive drives the roadgraph's own
       path at its own speeds; boarding.js is a walk to the door and a beat.
     · the town: a road grid south of the gate and blocks of solid boxes.

   THE LOG IS NOT THE GAME'S OWN OPINION. Whether the player could see a man is
   worked out here: his head, chest and knees through the true frustum (no
   padding), a ray to each against every collider that is not glass, and at
   least MIN_SHARE of the screen tall (7 pixels of 1080, or the same share of a phone). What it reports, for every guard:
     popIn    he came into being, or was switched on, in plain view
     popOut   he was taken away, or switched off, in plain view
     jump     more than 1.5 m in one step, seen, or within 15 m of the player
     near     minted or taken away within 15 m (you would have heard him)
     behind   you looked away and he was somewhere no legs could have taken
              him, or gone, or standing where nobody stood seconds before
   ============================================================ */
import fs from "fs";
import vm from "vm";
import { execFileSync } from "child_process";
export const ROOT = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const MIN_SHARE = 0.0065, HEAR = 15, STEP_MAX = 1.5, MEM = 6;

export function makeWorld(o) {
  o = o || {};
  const from = o.from || null;                          // a git ref: protection.js and motorcade.js as they were there
  const OLD = new Set(o.oldFiles || ["src/city/protection.js", "src/city/motorcade.js", "src/city/compoundcrew.js"]);
  const phone = o.device === "phone", aspect = o.aspect || (phone ? 390 / 760 : 16 / 9);
  const ctx = { console, Math: Object.create(Math), Date, JSON, Object, Array, Number, String, Boolean, Set, Map, WeakMap, WeakSet, Float32Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Int8Array, Uint8Array, Uint8ClampedArray, Float64Array, ArrayBuffer, DataView, Symbol, Error, TypeError, RangeError, RegExp, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise, URLSearchParams, URL, setInterval: () => 0, clearInterval() {}, clearTimeout() {} };
  // seeded chance: two runs of one scene are the same run
  let rs = (o.seed || 20261222) >>> 0; ctx.Math.random = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  for (const k of Object.getOwnPropertyNames(Math)) if (k !== "random") Object.defineProperty(ctx.Math, k, { value: Math[k], enumerable: false, writable: true, configurable: true });
  const timers = [];
  ctx.setTimeout = (fn, ms) => { timers.push({ fn, at: (ctx.CBZ ? ctx.CBZ.now : 0) + (ms || 0) }); return timers.length; };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.addEventListener = function () {}; ctx.removeEventListener = function () {}; ctx.location = { search: "", hash: "", href: "http://x/" }; ctx.navigator = { userAgent: "node", maxTouchPoints: 0 };
  ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; ctx.innerWidth = 1280; ctx.innerHeight = 720; ctx.devicePixelRatio = 1; ctx.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  ctx.performance = { now: () => (ctx.CBZ ? ctx.CBZ.now : 0) }; ctx.requestAnimationFrame = function () { return 0; };
  const ctx2d = (c) => new Proxy({ canvas: c, getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; }, createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }, measureText(t) { return { width: String(t).length * 8 }; }, createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; }, createPattern() { return {}; } }, { get(t, k) { return k in t ? t[k] : function () {}; }, set(t, k, v) { t[k] = v; return true; } });
  const el = () => ({ width: 300, height: 150, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, children: [], appendChild() {}, remove() {}, setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; }, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } });
  ctx.document = { createElement: el, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, body: el(), head: el(), documentElement: el(), addEventListener() {} };
  vm.createContext(ctx);
  const read = (rel) => (from && OLD.has(rel) ? execFileSync("git", ["-C", ROOT, "show", from + ":" + rel], { maxBuffer: 1 << 26 }).toString() : fs.readFileSync(ROOT + "/" + rel, "utf8"));
  // (the office file's walk through the house is ticked by the file's own big update, which this check leaves off: its walkers are handed out)
  const PATCH = { "src/city/president_office.js": (t) => t.replace("walkHouse: walkHouse,", "walkHouse: walkHouse, _walkers: tickWalkers,") };
  const load = (rel) => vm.runInContext((PATCH[rel] || ((t) => t))(read(rel)), ctx, { filename: rel });
  load("src/vendor/three.r187.js");
  const THREE = ctx.THREE, upd = [], alw = [], days = [], errors = [];
  const matCache = new Map();
  const CBZ = ctx.CBZ = {
    CONFIG: {}, colliders: [], platforms: [], losBlockers: [], now: 0, game: { mode: "city", state: "title", wanted: 0, cash: 100000, cityWorld: {} }, deviceClass: phone ? "phone" : "desktop", isMobileDevice: phone, qualityLevel: 3,
    cmat(c, m) { m = m || {}; const k = c + "|" + (m.emissive || 0) + "|" + (m.ei || 0); if (!matCache.has(k)) { const q = new THREE.MeshLambertMaterial({ color: c, emissive: m.emissive || 0 }); q._shared = true; matCache.set(k, q); } return matCache.get(k); },
    boxGeom(w, h, d) { return new THREE.BoxGeometry(w, h, d); },
    hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
    updaters: upd, onUpdate(n, fn) { upd.push({ o: n, fn, i: upd.length }); }, onAlways(n, fn) { alw.push({ o: n, fn, i: alw.length }); }, onNewDay(fn) { days.push(fn); },
    _lm: [], addLandmass(fn, order) { this._lm.push({ fn, order }); }, markPlatformsDirty() {}, economyMode: () => true,
    seedStream(n) { let x = 7; for (const c of String(n)) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; },
  };
  CBZ.mat = CBZ.cmat; CBZ.cityPools = { add() {} }; CBZ.economyMode = () => true;
  const quiet = (fn) => { const e = console.error, w = console.warn, l = console.log; console.error = (...a) => errors.push(a.map((x) => (x && x.stack ? x.stack.split("\n").slice(0, 3).join(" < ") : String(x))).join(" ")); console.warn = () => {}; console.log = () => {}; try { return fn(); } finally { console.error = e; console.warn = w; console.log = l; } };
  quiet(() => {
    const mine = { updaters: upd, onUpdate: CBZ.onUpdate, onAlways: CBZ.onAlways, cmat: CBZ.cmat };
    load("src/config.js"); Object.assign(CBZ, mine);          // (its flags and its appear/vanish contract; the clock here is this file's)
    CBZ.aloft ||= () => false; CBZ.houseSkin ||= { garden() {}, flush() {}, clear() {}, pending: () => false }; CBZ.vegetationKit ||= { shrubs() {}, trees() {} }; CBZ.railStock ||= { CONT: { L: 12.2, W: 2.44, H: 2.59 }, container: () => new THREE.BoxGeometry(1, 1, 1), containerPaint: () => [0.4, 0.4, 0.4] };
    for (const rel of ["src/city/flags.js", "src/systems/solidground.js", "src/systems/physics.js", "src/systems/stairs.js", "src/systems/bodydoors.js", "src/city/buildings_civic.js", "src/city/facade_openings.js", "src/city/buildings.js", "src/city/interior_programs.js", "src/city/elevators.js", "src/city/furniture.js", "src/world/roombuild.js", "src/city/govcomplex.js"]) load(rel);
    // the real player step is not this check's: the script moves him
    for (let i = upd.length - 1; i >= 0; i--) if (upd[i].o === 10) upd.splice(i, 1);
  });

  // ---- the ground, the estate, the town ----------------------------------------
  CBZ.registerCityRegion = (city, r) => { (city.regions = city.regions || []).push(r); return r; }; CBZ.registerNoSpawnZone = () => {};
  const root = new THREE.Group();
  const city = { root, roads: [], lots: [], shopLots: [], regions: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500, center: { x: 0, z: 0 }, clampToCity(p) { return p; } };
  quiet(() => CBZ._lm.find((l) => l.order === 42).fn(city));
  CBZ.city = { arena: city, root, playerActor: null, note(t) { said.push({ t: T, who: "note", line: t }); }, canAfford: () => true, spend() {}, big() {} }; CBZ.scene = root;
  city.roads = city.roads.filter((r) => r);
  const road = (x, z, vertical, len, w) => city.roads.push({ x, z, vertical, len, w: w || 18, district: "town" });
  // the gate faces +z at the estate's south wall; the town is a grid past it
  const site = CBZ.govComplexes.find((s) => s.id === "execmansion"), S = site.security, gx = site.cx, gz = site.rect.maxZ;
  road(gx, gz + 190, true, 380); for (const z of [gz + 60, gz + 160, gz + 260, gz + 360]) road(gx, z, false, 900); for (const x of [gx - 300, gx - 150, gx + 150, gx + 300]) road(x, gz + 210, true, 300);
  const blocks = [];
  for (const bx of [gx - 225, gx - 75, gx + 75, gx + 225]) for (const bz of [gz + 110, gz + 210, gz + 310]) { const c = { minX: bx - 48, maxX: bx + 48, minZ: bz - 24, maxZ: bz + 24, y0: 0, y1: 22, ref: null }; CBZ.colliders.push(c); blocks.push(c); }
  CBZ.markCollidersDirty();

  // ---- the player and the lens --------------------------------------------------
  const cam = CBZ.camera = new THREE.PerspectiveCamera(phone && aspect < 1 ? 74 : 62, aspect, 0.1, 2000);
  const P = CBZ.player = { pos: new THREE.Vector3(gx, 0, gz - 60), dead: false, hp: 100, maxHp: 100, speed: 0, grounded: true, driving: false, isPlayer: true };
  const pg = new THREE.Group(); pg.position.copy(P.pos);
  CBZ.playerChar = { group: pg, parts: {} };
  const PA = CBZ.city.playerActor = { isPlayer: true, pos: P.pos, group: pg, get dead() { return P.dead; }, name: "You", hp: 100 };
  CBZ.cam = { yaw: 0, pitch: 0.12 };
  const camOpt = { any: false, minT: 0.02, filter: (c) => !(c.ref && c.ref.material && (c.ref.material.transparent || c.ref.material.opacity < 1)) };
  const _camHit = {};
  function placeCamera() {
    pg.position.copy(P.pos);
    const y = CBZ.cam.yaw, p = CBZ.cam.pitch, ex = P.pos.x, ey = P.pos.y + 1.6, ez = P.pos.z;
    const bx = Math.sin(y) * Math.cos(p), by = Math.sin(p), bz = Math.cos(y) * Math.cos(p);     // backwards from where he looks
    CBZ.rayColliders(ex, ey, ez, bx, by, bz, 4.6, _camHit, camOpt); const d = _camHit.hit ? Math.max(0.25, _camHit.t - 0.25) : 4.4;
    cam.position.set(ex + bx * d, ey + by * d + 0.25, ez + bz * d); cam.lookAt(ex - Math.sin(y) * 20, ey + 0.2 - by * 20, ez - Math.cos(y) * 20); cam.updateMatrixWorld(true);
    if (!isFinite(cam.position.x + cam.matrixWorldInverse.elements[0])) throw new Error("the lens is nowhere: this check would be blind");
  }

  // ---- what the pages' other files would answer ----------------------------------
  let T = 0; const said = [], phoneLines = [];
  Object.assign(CBZ, {
    cityPeds: [], cityCars: [], cityCops: [], sight: () => ({ x: cam.position.x, y: cam.position.y, z: cam.position.z, far: phone ? 300 : 500, reach: 420, airborne: false }),
    citySay(p, line) { said.push({ t: T, who: (p && p.name) || "?", line, d: p && p.pos ? Math.round(Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z)) : null }); return true; }, speech: { phone(line) { phoneLines.push({ t: T, line }); said.push({ t: T, who: "phone", line }); } },
    // (city/origins.js: true for the WHOLE run of a character who began with an opening, not only while it plays; the opening's own camera is camIntroActive)
    cityOriginIntroActive: () => true, camIntroActive: () => false,
    cityFeed() {}, animChar() {}, setCharPose() {}, syncActorWeapon() {}, cityRelShift() {}, cityMintName: (r) => ["Ada", "Ben", "Cy", "Dee", "Fay", "Gus", "Hal", "Ivo", "Jo", "Kit"][(r() * 10) | 0] + " " + ["Reyes", "Lind", "Moreau", "Hale", "Novak", "Varga", "Okoro", "Pryce", "Stone", "Webb"][(r() * 10) | 0],
    cityKillPed(p) { if (!p.dead) { p.dead = true; p.deadT = 0; } }, cityAlarm() {}, cityExplosion() {}, cityHasGun: () => false, worldDay: () => W.day, dayTime: () => W.day, citySunHour: () => 11, interactions: { registerZone() {}, registerFor() {}, describe() {}, registerFixtures() {}, register() { return true; } }, propRegisterSeat() {},
    gov: { holds: () => null, deploy() {} }, cityWakeCar() {},
  });
  // DISMISSED: the street's walk takes him (city/brain_city.js); leave.js decides when he goes
  CBZ.cityDismiss = (p) => { p.moveOrder = null; p.controlled = false; p.staffPost = null; p.rage = null; p._post = null; p.npcWanted = 0; p._iOnly = false; if (p.organization === "state") p.organization = null; const a = Math.atan2(p.pos.x - P.pos.x, p.pos.z - P.pos.z); p.state = "walk"; p.target.set(p.pos.x + Math.sin(a) * 60, 0, p.pos.z + Math.cos(a) * 60); return true; };

  // ---- city/peds.js, the parts a guard touches -----------------------------------
  const VIS = phone ? 45 : 115, REVEAL_NEAR = 40, pendS = [], pendV = [];
  CBZ.pedDrawBand = () => { const v = VIS, pre = v + 8, hide = pre + 18; return { vis: v, preVis: pre, hide, held: Math.max(hide * 1.342, 200), post: v + 60 }; };
  let pid = 0;
  CBZ.cityMakePed = (x, z, r, op) => {
    op = op || {}; r = r || Math.random;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const p = { id: ++pid, pos: g.position, group: g, char: { group: g, parts: {} }, name: op.name || CBZ.cityMintName(r), gender: op.gender || "m", kind: op.kind || "civilian", job: op.job, archetype: op.archetype, armed: !!op.armed, weapon: op.weapon || null, ammo: 30, hp: op.hp || 100, maxHp: op.hp || 100, dead: false, ko: 0, baseSpeed: 1.5 + r() * 1.0, speed: 0, slice: (r() * 8) | 0,
      target: new THREE.Vector3(x, 0, z), state: "walk", pause: 0, path: null, finalGoal: null, rage: null, controlled: !!op.controlled, enterT: 0, alarmed: 0, fear: 0, aggr: op.aggr || 0,
      _spawnHidden: !op.allowVisibleSpawn && CBZ.game.state === "playing", _mintedAt: T };
    if (p._spawnHidden) g.visible = false;
    return p;
  };
  CBZ.cityPersonWake = (p, on) => { if (p && on != null) p._recKeep = !!on; return p; };
  const _o = {};
  function move(p, dt) {
    if (p.dead || p.inCar || p._npcAttached || p.ko > 0) return;
    if (typeof fights !== "undefined" && fights.holds.some((S) => !S.done && S.t === p && S.phase !== "approach")) return;      // (somebody has him by the arm: city/peds.js leaves a held body to systems/verbs.js)
    const M = CBZ.moves, m = M.motor(p);
    if ((p.staffPost || p.vendor)) { M.step(m, p.pos, p.group.rotation.y, p.pos.x, p.pos.z, { speed: 0, stop: 0.3 }, dt); p.speed = 0; feet(p); return; }
    if (p.moveOrder && p.moveOrder.t > 0 && CBZ.now - p.moveOrder.t > 500) p.moveOrder = null;
    // (one of a line before a crowd is walked by city/police.js, which knows posts and no move orders: without one he goes off on his beat)
    const P0 = p.kind === "cop" && p._mob != null ? p._post || { x: 0, z: 0 } : null;
    const ord = P0 ? { x: P0.x, z: P0.z, speed: P0.v || p.baseSpeed, stop: P0.tol || 0.8, face: P0.fx != null && Math.hypot(P0.x - p.pos.x, P0.z - p.pos.z) < 1 ? Math.atan2(P0.fx, P0.fz) : null } : p.moveOrder; let spd = p.baseSpeed;
    if (p.state === "flee") spd *= 2.2; else if (p.state === "fight" || p.state === "confront") spd *= 1.7; else if (p.state !== "walk" && p.state !== "wander") spd = 0;
    if (p.state === "fight" && p.rage && !p.rage.dead) { const d = Math.hypot(p.rage.pos.x - p.pos.x, p.rage.pos.z - p.pos.z); if (d < 14) spd = 0; else p.target.set(p.rage.pos.x, 0, p.rage.pos.z); }
    if (p._boardRun && spd > 0) spd = Math.max(spd, p.baseSpeed * 1.9);
    if (ord) spd = ord.speed != null ? ord.speed : p.baseSpeed;
    if (!ord && p.path && p.path.length) { const q = p.path[0]; if (Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < (p.path.length > 1 ? 1.2 : 0.6)) { p.path.shift(); if (p.path.length) p.target.set(p.path[0].x, 0, p.path[0].z); else { p.path = null; p.pause = 0.5; } } else p.target.set(q.x, 0, q.z); }
    if (p.pause > 0) { p.pause -= dt; if (!ord) spd = 0; }
    if (!ord && CBZ.pedNav) CBZ.pedNav.step(p, dt);
    const tx = ord ? ord.x : p.target.x, tz = ord ? ord.z : p.target.z;
    _o.speed = spd; _o.stop = ord ? (ord.stop != null ? ord.stop : 0.35) : 0.45; _o.leg = ord ? !!ord.leg : !!(CBZ.pedNav && CBZ.pedNav.owns(p) && p._nav && p._nav.pts && p._nav.i < p._nav.pts.length - 1); _o.accel = spd > 3 ? 5.5 : 3.6;
    _o.vffX = ord ? ord.vffX || 0 : 0; _o.vffZ = ord ? ord.vffZ || 0 : 0; _o.face = ord && ord.face != null ? ord.face : null; _o.strafe = !!(ord && ord.strafe); _o.lod = 1; _o.nbrs = null; _o.nbrN = 0;
    const x0 = p.pos.x, z0 = p.pos.z;
    M.step(m, p.pos, p.group.rotation.y, tx, tz, _o, dt); p.group.rotation.y = m.yaw; p.speed = m.speed;
    CBZ.collide(p.pos, 0.32, p.pos.y + 0.42, p.pos.y + 1.7);
    feet(p); void x0; void z0;
  }
  function feet(p) { if (p._occupyY > 0.2 && !p._floorReal) return; let g0 = 0; try { g0 = CBZ.groundAt(p.pos.x, p.pos.z, p.pos.y); } catch (e) { g0 = 0; } if (isFinite(g0)) p.pos.y += Math.max(-9 / 30, Math.min(6 / 30, g0 - p.pos.y)); }
  CBZ.onUpdate(34, (dt) => {
    pendS.length = pendV.length = 0; const pre = VIS + 8, hide = pre + 18;
    for (const p of CBZ.cityPeds.slice()) {
      if (p.dead) continue;
      if (p._npcAttached) { const c = p.inCar; if (c && c.pos) p.pos.set(c.pos.x + (p._seatOff ? p._seatOff.x : 0), c.pos.y || 0, c.pos.z + (p._seatOff ? p._seatOff.z : 0)); if (p._spawnHidden) { p.group.visible = false; pendS.push(p); } continue; }
      const d2 = (p.pos.x - cam.position.x) ** 2 + (p.pos.z - cam.position.z) ** 2, imp = p.controlled && !p._lodOk, was = p.group.visible;
      let vis = false;
      if (p._spawnHidden) pendS.push(p);
      else if (was) vis = imp || d2 < hide * hide || (d2 < (hide * 1.8) ** 2 && !CBZ.npcTransitionSafe(p.pos.x, p.pos.z, { minDistance: 0, maxDistance: 1e9, y: p.pos.y + 1.05, occlusion: true }));
      else if (imp || d2 < pre * pre) { if (CBZ.game.state !== "playing" || d2 >= Math.min(500 * 0.88, 360) ** 2) vis = imp || d2 < VIS * VIS; else pendV.push(p); }
      p.group.visible = vis;
      move(p, dt);
    }
  });
  CBZ.onAlways(95.5, () => {
    for (const p of pendS) { if (p.dead || !p._spawnHidden) continue; const d2 = p.pos.distanceToSquared(cam.position); if (d2 >= (VIS + 8) ** 2) { p._spawnHidden = false; continue; }
      if (CBZ.npcTransitionSafe(p.pos.x, p.pos.z, { minDistance: 0, maxDistance: 1e9, y: p.pos.y + 1.05, occlusion: d2 > REVEAL_NEAR ** 2 })) { p._spawnHidden = false; p.group.visible = true; }
      else if (CBZ.npcRevealSafe && (p._allowForcedReveal || (p.controlled && !p._lodOk && (p._occupyY || 0) > 0.2)) && CBZ.npcRevealSafe(p, W.dt)) { p._spawnHidden = false; p.group.visible = true; } }
    for (const p of pendV) { if (p.dead || p._spawnHidden || p.group.visible) continue; const d2 = p.pos.distanceToSquared(cam.position); if (CBZ.npcTransitionSafe(p.pos.x, p.pos.z, { minDistance: 0, maxDistance: 1e9, y: p.pos.y + 1.05, occlusion: d2 > REVEAL_NEAR ** 2 })) p.group.visible = true; }
    pendS.length = pendV.length = 0;
  });

  // ---- cars and seats (stand-ins) ------------------------------------------------
  const SEATS = { driver: [0.42, 0.15], shotgun: [-0.42, 0.15], rearL: [0.42, -0.85], rearR: [-0.42, -0.85] };
  const seatOff = (c, id) => { const s = SEATS[id] || SEATS.rearR, h = c.heading; return { x: Math.cos(h) * s[0] + Math.sin(h) * s[1], z: -Math.sin(h) * s[0] + Math.cos(h) * s[1] }; };
  const doorOf = (c, id) => { const s = SEATS[id] || SEATS.rearR, h = c.heading, r = s[0] > 0 ? 1.5 : -1.5; return { x: c.pos.x + Math.cos(h) * r + Math.sin(h) * s[1], z: c.pos.z - Math.sin(h) * r + Math.cos(h) * s[1] }; };
  CBZ.cityMakeCar = (x, z, h) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = h || 0; root.add(g); const c = { pos: g.position, group: g, heading: h || 0, v: 0, dead: false, seats: {}, model: { name: "car" }, _car: true, _occFrame: true }; CBZ.cityCars.push(c); return c; };
  CBZ.cityAddParkedCar = (x, z, h) => CBZ.cityMakeCar(x, z, h); CBZ.carOccupancyClear = () => {};
  CBZ.cityScrapCar = (c) => { const i = CBZ.cityCars.indexOf(c); if (i >= 0) CBZ.cityCars.splice(i, 1); if (c.group.parent) c.group.parent.remove(c.group); };
  CBZ.npcLife = { attach(p, parent, a) { p._npcAttached = true; p._seatOff = null; void parent; void a; return true; }, detach(p) { p._npcAttached = false; p._seatOff = null; return true; } };
  CBZ.cityUnseat = (p, op) => { p._npcAttached = false; p._seatOff = null; p.inCar = null; if (op && op.x != null) { p.pos.set(op.x, 0, op.z); p.target.set(op.x, 0, op.z); } p.state = (op && op.state) || "walk"; return true; };
  CBZ.carSeatPlacement = (c, id) => (SEATS[id] ? { parent: c.group, anchor: { x: SEATS[id][0], y: 0.3, z: SEATS[id][1] } } : null);
  CBZ.carSeats = { claim(c, id, who) { c.seats[id] = who; }, occupant(c, id) { return c.seats[id] || null; }, releaseRef(c, p) { for (const k in c.seats) if (c.seats[k] && c.seats[k].ref === p) c.seats[k] = null; } };
  const arcs = [];
  CBZ.boardingHolds = (p) => !!(p && (p._cbzArc || p._cbzSeat || p._cbzDriving));
  CBZ.boarding = {
    board(p, c, op) { if (!p || p.dead || !c || p._cbzSeat || p._cbzArc) return false; const free = (op && op.slot === "driver" ? ["driver"] : ["shotgun", "rearL", "rearR"]).find((k) => !c.seats[k] && !(P._vehicle === c && k === "driver")); if (!free) return false; c.seats[free] = { kind: "npc", ref: p }; p._cbzArc = { c, id: free, t: 0, run: !!(op && op.run), dir: "in" }; arcs.push(p); return true; },
    alight(p) { if (!p || !p._cbzSeat || p._cbzArc) return false; p._cbzArc = { c: p._cbzSeat.veh, id: p._cbzSeat.id, t: 0, dir: "out" }; arcs.push(p); return true; },
    seatById: (c, id) => (SEATS[id] ? { id, side: Math.sign(SEATS[id][0]), z: SEATS[id][1], doorX: SEATS[id][0] > 0 ? 1 : -1 } : null), seatOf: (p) => (p && p._cbzSeat ? p._cbzSeat : null), door() {}, freeSeats: (c) => ["shotgun", "rearL", "rearR"].filter((k) => !c.seats[k]).length, seatsOf: () => Object.keys(SEATS).map((id) => ({ id })), squadBoard() { return 0; },
    aboard: (c) => CBZ.cityPeds.filter((p) => p._cbzSeat && p._cbzSeat.veh === c),
  };
  CBZ.onUpdate(33.5, (dt) => { for (let i = arcs.length - 1; i >= 0; i--) { const p = arcs[i], a = p._cbzArc; if (!a || p.dead) { arcs.splice(i, 1); p._cbzArc = null; continue; } const d = doorOf(a.c, a.id); a.t += dt;
    if (a.dir === "in") { const dd = Math.hypot(d.x - p.pos.x, d.z - p.pos.z); if (dd > 0.8 && a.t < 30) { p.state = "walk"; p.controlled = true; p._boardRun = a.run; p.moveOrder = Object.assign(p.moveOrder || {}, { x: d.x, z: d.z, speed: a.run ? 4.6 : 2, stop: 0.3, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: CBZ.now }); continue; }
      if (dd > 3) { a.c.seats[a.id] = null; arcs.splice(i, 1); p._cbzArc = null; continue; }
      p.moveOrder = null; p.inCar = a.c; p._npcAttached = true; p._seatOff = seatOff(a.c, a.id); p._cbzSeat = { veh: a.c, id: a.id, role: "guard" }; p._cbzArc = null; p.state = "sit"; arcs.splice(i, 1); }
    else if (a.t > 0.9) { a.c.seats[a.id] = null; p._npcAttached = false; p._seatOff = null; p.inCar = null; p._cbzSeat = null; p._cbzArc = null; p.pos.set(d.x, 0, d.z); p.target.set(d.x, 0, d.z); p.state = "walk"; arcs.splice(i, 1); } } });
  CBZ.cityEnterVehicle = (c) => { P.driving = true; P._vehicle = c; c.player = true; c.seats.driver = { kind: "player", ref: P }; P._seat = "driver"; return true; };
  CBZ.citySeatShift = (op) => { const c = P._vehicle, to = op && op.to; if (!c || !SEATS[to] || (c.seats[to] && c.seats[to].ref !== P)) return false; CBZ.carSeats.releaseRef(c, P); c.seats[to] = { kind: "player", ref: P }; P._seat = to; return true; };
  CBZ.cityPaxAboard = (c) => P._vehicle === c && P._seat !== "driver";
  CBZ.cityExitVehicle = () => { const c = P._vehicle; if (!c) return; const d = doorOf(c, P._seat || "driver"); CBZ.carSeats.releaseRef(c, P); P.driving = false; P._vehicle = null; c.player = false; P.pos.set(d.x, 0, d.z); };
  CBZ.cityVehicleBlockedAt = (x, z, r) => blocks.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r);
  CBZ.cityClearRouteDrive = (c) => { c._routeDrive = null; };
  CBZ.cityRouteDrive = (c, op) => (c._routeDrive = Object.assign({ mode: "goto", topV: 14, stopDist: 0, route: null, s: 0, dirty: true, arrived: false }, op));
  CBZ.cityRouteLength = (c, x, z) => { const r = plan(c, x, z); return r ? r.P.len : null; };
  // the nearest kerb: the outside lane of the nearest street (city/assistant.js CBZ.cityKerbSpot)
  CBZ.cityKerbSpot = (x, z, op) => { let b = null, bd = (op && op.reach) || 160; for (const r of city.roads) { const h = r.len / 2 - 14, al = Math.max(-h, Math.min(h, r.vertical ? z - r.z : x - r.x)); for (const s of [-1, 1]) { const la = s * (r.w / 2 - 1.4), px = r.vertical ? r.x + la : r.x + al, pz = r.vertical ? r.z + al : r.z + la, d = Math.hypot(px - x, pz - z); if (d < bd && d > 4 && !CBZ.cityCars.some((c) => c !== (op && op.ignore) && Math.hypot(c.pos.x - px, c.pos.z - pz) < 6)) { bd = d; b = { x: px, z: pz, heading: r.vertical ? (s > 0 ? Math.PI : 0) : (s > 0 ? Math.PI / 2 : -Math.PI / 2), road: r }; } } } return b; };
  function plan(c, x, z) { const RG = CBZ.roadGraph, G = RG.of(city.roads); let R = null; try { R = RG.route(G, { x: c.pos.x, z: c.pos.z }, { x, z }); } catch (e) { R = null; } if (!R || !R.pts || R.pts.length < 2) return null; const L = RG.lanes(G, R), PP = RG.path([{ x: c.pos.x, z: c.pos.z }].concat(L.pts.slice(1), [{ x, z }]), [0].concat(L.radii.slice(1), [0]), null); return { P: PP, capC: PP.caps(20, 3.2, 4.5, 1), kind: "road", tx: x, tz: z, at: CBZ.now }; }
  CBZ.onUpdate(37, (dt) => { for (const c of CBZ.cityCars) { const rd = c._routeDrive; if (!rd || c.player) continue; if (rd.target && rd.target.pos) { rd.goalX = rd.target.pos.x; rd.goalZ = rd.target.pos.z; if (rd.route && Math.hypot(rd.goalX - rd.route.tx, rd.goalZ - rd.route.tz) > 12 && CBZ.now - rd.route.at > 1350) rd.dirty = true; }
    if (!rd.route || rd.dirty) { rd.route = plan(c, rd.goalX, rd.goalZ); rd.s = 0; rd.dirty = false; rd.arrived = false; if (!rd.route) { rd.arrived = true; c.v = 0; continue; } }
    const PP = rd.route.P, rem = PP.len - rd.s; let v = Math.min(rd.topV, CBZ.roadGraph.capAt(PP, rd.s, rd.route.capC), Math.sqrt(2 * 3.5 * Math.max(0, rem - (rd.stopDist || 0)))); c.v += Math.max(-7 * dt, Math.min(4 * dt, v - c.v)); rd.s = Math.min(PP.len, rd.s + c.v * dt); const q = CBZ.roadGraph.pathAt(PP, rd.s); c.pos.x = q.x; c.pos.z = q.z; c.heading = q.h; c.group.rotation.y = q.h; if (rem < 1.2 || (rd.stopDist && rem < rd.stopDist + 0.6)) { rd.arrived = true; c.v = 0; } } });
  // your own car, driven by the script
  const drive = { c: null, pts: null, i: 0, v: 0, want: 18 };

  // ---- the real systems on top ----------------------------------------------------
  quiet(() => {
    for (const rel of ["src/systems/roadgraph.js", "src/city/roadrules.js", "src/entities/moves.js", "src/systems/brain.js", "src/systems/navgrid.js", "src/city/pednav.js", "src/systems/leave.js", "src/city/occupy.js", "src/city/garrison.js", "src/city/security.js", "src/city/brain_protection.js"]) load(rel);
    for (let i = upd.length - 1; i >= 0; i--) if (upd[i].o === 37.2) upd.splice(i, 1);      // roadrules' traffic upkeep
    load("src/city/protection.js"); load("src/city/presidency.js"); load("src/city/president_office.js"); load("src/city/motorcade.js"); if (o.yard) load("src/city/compoundcrew.js");
  });
  CBZ.cityVehicleBlockedAt = (x, z, r) => blocks.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r);
  // THE SEAT: who is President. The real presidency.js reads the ledger; here it is one switch.
  const seat = { on: false, npc: null, lock: false, bus: {} };
  const PZ = CBZ.presidency;
  Object.assign(PZ, { seat: () => (seat.on ? { id: "republic", kind: "country", rec: {} } : null), current: () => (seat.on ? { kind: "player", seatId: "republic", sid: "player", ped: null, name: "You" } : seat.npc ? { kind: "npc", ped: seat.npc, seatId: "republic", sid: "x1", name: seat.npc.name } : { kind: "vacant" }), site: () => site, lockdown: () => ({ active: seat.lock }), emit(k, p) { (seat.bus[k] || []).forEach((f) => f(p)); }, on(k, f) { (seat.bus[k] = seat.bus[k] || []).push(f); }, onAssassinated() {}, serves: () => null });
  // the office and the staff keep no people of their own in this check
  const KEEP = [0.02, 22.95, 23, 23.05, 33.5, 33.6, 34, 34.3, 34.32, 34.9, 35.75, 35.795, 36.6, 36.63, 37, 41.915, 41.92, 41.96, 42.4, 42.5, 99.97];
  for (let i = upd.length - 1; i >= 0; i--) if (!KEEP.includes(upd[i].o)) upd.splice(i, 1);
  const onUpd0 = (o0, fn) => upd.push({ o: o0, fn, i: upd.length });
  // of the office file only the walk through the house (its walkers) runs
  // THE CROWD (o.crowd): the real crowd store, the fence and its pen, the crowd engine, the political model and the President's public life
  // (city/perimeter.js, mob.js, politics.js, president_public.js), on a seat whose record is one plain country
  // BODIES ARE SOLID TO EACH OTHER (o.contact): the real systems/humancontact.js, and who it puts on the floor (the fall itself is a stand-in: he lies there 1.4 s)
  const floored = [];
  if (o.contact) {
    KEEP.push(10.8, 11.5, 11.6, 38);
    const n = upd.length;
    quiet(() => { load("src/systems/spatialgrid.js"); load("src/systems/humancontact.js"); });
    for (let i = upd.length - 1; i >= n; i--) if (![10.8, 11.5, 11.6, 38].includes(upd[i].o)) upd.splice(i, 1);
    CBZ.verbs = CBZ.verbs || {};
    CBZ.verbs.react = () => true;
    CBZ.verbs.knockdown = (a, q) => { if (a.isPlayer || a === P) return true; a.ko = Math.max(a.ko || 0, 1.4); let who = null, bd = 9; for (const b of CBZ.cityPeds) { if (b === a || b.dead) continue; const d = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z); if (d < bd) { bd = d; who = b; } } floored.push({ t: +T.toFixed(1), who: a.name, role: a._protRole || a.job, by: who ? who.name + " (" + (who._protRole || who.job) + ")" : null, ran: +Math.hypot(who ? who._bcVx || 0 : 0, who ? who._bcVz || 0 : 0).toFixed(1), at: [+(a.pos.x - P.pos.x).toFixed(1), +(a.pos.z - P.pos.z).toFixed(1)], power: q && q.power }); return true; };
    onUpd0(33.9, (dt) => { for (const p of CBZ.cityPeds) if (p.ko > 0) p.ko = Math.max(0, p.ko - dt); });
  }
  const crowdBits = { news: [], voice: null, rec: null };
  /* THE STORM (o.storm, with o.crowd): the real city/president_storm.js, and what it asks of files that are not here. STAND-INS, all of them: a shot
     (a line of sight through the house's own walls, 34 each, his own rounds counted down; a guard hits with every second one, twice a second,
     somebody who picked the gun up from the floor with every fourth: in the page, 2026-12-22, seventeen of the crowd died in the house and none of the guards), a fist (9 a blow at arm's length; at
     nothing left he lies there, he does not die), a gun on the floor, and two men holding a third (systems/verbs.js: here a rope between two bodies). */
  const fights = { shots: 0, blows: 0, killed: [], ko: 0, holds: [] };
  function stormBits(loadNew) {
    KEEP.push(34.6, 39.3, 39.31, 91);
    const _h = {}, los = (ax, ay, az, bx, by, bz) => { const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1; return !CBZ.rayColliders(ax, ay, az, dx / L, dy / L, dz / L, Math.max(0, L - 0.35), _h, { any: true }); };
    CBZ.clearLineOfFire = los; const drops = CBZ.cityDrops = [];
    CBZ.cityDropWeapon = (x, z, weapon, ammo, op) => { drops.push({ x, z, y: (op && op.y) || 0, weapon, ammo }); return true; };
    CBZ.cityNearestDrop = (x, z, r, op) => { let b = -1, bd = r; for (let i = 0; i < drops.length; i++) { const d = drops[i]; if (d.gone || Math.abs(d.y - ((op && op.y) || 0)) > 1.5 || (d._claimedBy && d._claimedBy !== (op && op.ped) && !d._claimedBy.dead)) continue; const e = Math.hypot(d.x - x, d.z - z); if (e < bd) { bd = e; b = i; } } return b; };
    CBZ.cityPedTakeDrop = (p, i, cb) => { const d = drops[i]; if (!d || d.gone) return; d.gone = true; p.armed = true; p.weapon = d.weapon; p.ammo = Math.max(1, d.ammo | 0); if (cb) cb(p); };
    const kill0 = CBZ.cityKillPed; CBZ.cityKillPed = (p, imp, cause) => { if (!p || p.dead) return; p._vt = { by: imp && imp.attacker, cause }; if (p.armed) { CBZ.cityDropWeapon(p.pos.x, p.pos.z, p.weapon, p.ammo, { y: p.pos.y }); p.armed = false; } fights.killed.push({ t: +T.toFixed(1), who: p._stormer ? "crowd" : p._protUnit || p._protRole ? "guard" : p.job || "?", by: imp && imp.attacker && (imp.attacker._stormer ? "crowd" : imp.attacker.isPlayer ? "him" : "guard"), cause }); kill0(p); };
    const hurt = (a, t, n, gun) => {
      if (t === PA) { P.hp -= n; if (P.hp <= 0 && !P.dead) { P.dead = true; P._deathCause = gun ? "killed in the street" : "beaten in the street"; } return; }
      t.mem = a; t.hp -= n; if (t.hp <= 0) { if (gun) CBZ.cityKillPed(t, { attacker: a }, "shot"); else { t.hp = 12; t.ko = 14; fights.ko++; if (t.armed) { CBZ.cityDropWeapon(t.pos.x, t.pos.z, t.weapon, t.ammo, { y: t.pos.y }); t.armed = false; } t.rage = null; } return; }
      if (!t.rage && !t._st) { t.rage = a; t.state = "fight"; }
    };
    CBZ.onUpdate(34.6, (dt) => { for (const p of CBZ.cityPeds.slice()) {
      if (p.ko > 0) p.ko = Math.max(0, p.ko - dt); const t = p.rage; if (p.dead || p.ko > 0 || !t || t.dead || p.state !== "fight" || t.pos === undefined) continue;
      p._fcd = (p._fcd || 0) - dt; const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z), level = Math.abs(t.pos.y - p.pos.y) < 2.4; const hands = t._mob && !t.armed && !t._stormIn && !p._stormer && !(t._stormer && p.hp < p.maxHp * 0.4);
      if (p.armed && p.ammo > 0 && !hands) { if (d < 26 && level && p._fcd <= 0 && los(p.pos.x, p.pos.y + 1.4, p.pos.z, t.pos.x, t.pos.y + 1.2, t.pos.z)) { p._fcd = p._stormer ? 0.9 : 0.5; p.ammo--; fights.shots++; if (ctx.Math.random() < (p._stormer ? (d < 8 ? 0.3 : 0.15) : d < 8 ? 0.6 : 0.4)) hurt(p, t, 34, true); if (p.ammo <= 0) p.armed = false; } continue; }
      if (d < 1.5 && level) { if (p._fcd <= 0) { p._fcd = 1; fights.blows++; hurt(p, t, 9, false); } } else if (!hands) p.moveOrder = Object.assign(p.moveOrder || {}, { x: t.pos.x, z: t.pos.z, speed: 3.6, stop: 1.1, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: CBZ.now });
    } });
    const V = CBZ.verbs = CBZ.verbs || {}, feetAt = (q, y) => { const g0 = CBZ.groundAt(q.x, q.z, y + 0.45); if (isFinite(g0)) q.y = g0; };
    Object.assign(V, { playerActor: () => PA, isPlayer: (a) => a === PA || a === P, strike: () => true, assist: (a, S) => { S.b = a; return {}; }, unassist() {},
      escort(a, t, op) { if (!a || a.dead || !t || t.dead) return null; const S = { verb: "escort", def: {}, a, t, opts: op || {}, phase: "approach", work: 0.62, done: false, at: T }; fights.holds.push(S); return S; },
      release(S) { S.done = true; }, walk(S, S2, x, z, v, dt, face) { const q = S.a.pos, dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), k = Math.min(d, v * dt); if (d > 0.01) { q.x += dx / d * k; q.z += dz / d * k; feetAt(q, q.y); } S.a.group.rotation.y = face; S.yaw = face; return d; } });
    CBZ.onUpdate(91, () => { for (const S of fights.holds) { if (S.done) continue; if (S.phase === "approach") { const q = S.a.pos, t = S.t.pos; if (Math.hypot(q.x - t.x, q.z - t.z) < 1.1) { S.phase = "hold"; S.yaw = Math.atan2(t.x - q.x, t.z - q.z); } else { const d = Math.hypot(t.x - q.x, t.z - q.z); q.x += (t.x - q.x) / d * 0.06; q.z += (t.z - q.z) / d * 0.06; } continue; } const t = S.t.pos, x = S.a.pos.x + Math.sin(S.yaw) * S.work, z = S.a.pos.z + Math.cos(S.yaw) * S.work; t.x += (x - t.x) * 0.4; t.z += (z - t.z) * 0.4; feetAt(t, Math.max(t.y, S.a.pos.y)); } });
    loadNew("src/city/president_storm.js");
  }
  if (o.crowd) {
    CBZ.deviceClass = phone ? "phone" : "desktop";          // (config.js has its own idea of this machine)
    KEEP.push(38.788, 38.792, 38.9);
    const rec = { id: "republic", name: "the Republic", kind: "country", approval: o.approval != null ? o.approval : 55, population: 6000000, govType: "democracy", treasury: 1e6, office: { holder: "player" } }, store = {};
    crowdBits.rec = rec;
    CBZ.gov.holds = () => (seat.on ? { id: "republic", kind: "country", title: "President", rec } : null);
    CBZ.polity = { get: (id) => (id === "republic" ? rec : null), list: () => [] };
    CBZ.approvalShock = (id, d) => { if (CBZ.politics && CBZ.politics.owns(id)) CBZ.politics.shock(d); else rec.approval = Math.max(0, Math.min(100, rec.approval + d)); };
    const cw = { politics: { scandal: 0, emergencyPowers: 0 } }; CBZ.cityWorldEnsure = () => cw; CBZ.game.cityWorld = cw;
    PZ.seat = () => (seat.on ? { id: "republic", kind: "country", rec } : null); PZ.status = () => ({ approval: rec.approval, emergency: 0 }); PZ.politicsStore = () => store; PZ.cabinet = () => ({}); PZ.cabinetRecord = () => null; PZ.cabinetTitle = (r) => r;
    CBZ.PACE_DAY_SECONDS = 150; CBZ.dayCycleSeconds = () => 2880; const day0 = 3; CBZ.dayTime = () => day0 + 0.2 + T / 2880; CBZ.worldDay = () => day0 + Math.floor(T / 150); CBZ.citySunHour = () => 11;
    CBZ.presidentOffice.news = (h) => { crowdBits.news.push({ t: +T.toFixed(1), h }); };
    CBZ.citySpawnCop = (x, z) => { const p = CBZ.cityPostNpc(x, z, { job: "police officer", kind: "cop", armed: true, weapon: "Pistol", allowVisibleSpawn: true }); if (p) { p.kind = "cop"; CBZ.cityCops.push(p); } return p; };
    CBZ.unseen = CBZ.unseen || ((what, fn) => { if (!fn) return true; fn(); return { done: true, off() {} }; });      // (nobody looks here: core/sight.js)
    CBZ.cityStreetShot = () => true; CBZ.bodyWound = () => {};
    CBZ.crowdVoiceAt = (x, z, op) => { crowdBits.voice = Object.assign({ t: T }, op); return true; };
    const loadNew = (rel) => { const n = upd.length; load(rel); for (let i = upd.length - 1; i >= n; i--) if (!KEEP.includes(upd[i].o)) upd.splice(i, 1); };
    quiet(() => { for (const rel of ["src/systems/pushables.js", "src/entities/crowdstore.js", "src/city/perimeter.js", "src/city/politics.js"].concat(o.causes ? ["src/city/causes.js"] : [], ["src/city/mob.js", "src/city/president_public.js"], o.causes ? ["src/city/standoff.js"] : [], o.rivals ? ["src/city/address.js"] : [])) loadNew(rel); });
    if (o.storm) stormBits(loadNew);
  } else CBZ.perimeter = { pen: () => (o.pen ? { officers: o.pen } : null), penOpen: () => W.pen };

  // ================================================================ THE LOG
  const guards = new Map(), events = [], camHist = [];
  const isGuard = (p) => !!(p._protUnit || p._protRole || p._motorcade || p._occupySrc === "motorcade" || p._compoundCrew != null || p._ccRaid != null || p._wasGuard);
  const rayO = { any: true, minT: 0.05, filter: (c) => !(c.glass || c.window || (c.ref && c.ref.material && (c.ref.material.transparent || c.ref.material.opacity < 1))) }, _hit = {}, _v = new THREE.Vector3(), _m = new THREE.Matrix4();
  // could the player see a man standing at (x, y, z), from this lens?
  function sees(x, y, z, L) {
    const e = L.p; const d = Math.hypot(x - e.x, y + 1 - e.y, z - e.z); if (1.75 / (2 * d * Math.tan(cam.fov * Math.PI / 360)) < MIN_SHARE) return false;
    for (const h of [1.62, 1.15, 0.5]) { _v.set(x, y + h, z).applyMatrix4(L.m); if (_v.z > -0.12) continue; _v.applyMatrix4(cam.projectionMatrix); if (Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) continue; const dx = x - e.x, dy = y + h - e.y, dz = z - e.z, l = Math.hypot(dx, dy, dz) || 1; if (!CBZ.rayColliders(e.x, e.y, e.z, dx / l, dy / l, dz / l, Math.max(0.01, l - 0.3), _hit, rayO)) return true; }
    return false;
  }
  const lens = () => ({ t: T, p: { x: cam.position.x, y: cam.position.y, z: cam.position.z }, m: cam.matrixWorldInverse.clone() });
  function hist(x, y, z, since) { for (let i = camHist.length - 1; i >= 0; i--) { if (camHist[i].t < since) break; if (sees(x, y, z, camHist[i])) return T - camHist[i].t; } return null; }
  const pd = (q) => Math.hypot(q.x - P.pos.x, q.z - P.pos.z) + Math.abs((q.y || 0) - P.pos.y) * 0.5;
  function ev(kind, p, extra) { if (W.logging) events.push(Object.assign({ kind, t: +T.toFixed(2), scene: W.scene, who: p.name, role: p._protRole || p.job, d: +pd(p.pos).toFixed(1), at: [+p.pos.x.toFixed(1), +p.pos.y.toFixed(1), +p.pos.z.toFixed(1)] }, extra || {})); }
  // (a frame on which the player was put somewhere else is a cut: what is there is there)
  let lastP = null;
  function observe() {
    const cut = !lastP || (!P._vehicle && Math.hypot(P.pos.x - lastP.x, P.pos.z - lastP.z) > 20); lastP = { x: P.pos.x, z: P.pos.z }; if (cut) camHist.length = 0;
    const L = lens(); if (!camHist.length || T - camHist[camHist.length - 1].t >= 0.2) { camHist.push(L); while (camHist.length && T - camHist[0].t > MEM + 1) camHist.shift(); }
    const roster = new Set(CBZ.cityPeds);
    for (const p of CBZ.cityPeds) if (!guards.has(p) && isGuard(p)) { p._wasGuard = true; guards.set(p, { drawn: false, seen: false, x: p.pos.x, y: p.pos.y, z: p.pos.z, lastT: null, born: T, first: true, car: false }); }
    for (const [p, g] of guards) {
      if (p.dead) { guards.delete(p); continue; }                   // a body is the ground's
      const here = roster.has(p) && !!p.group.parent, drawn = here && p.group.visible, inCar = !!p.inCar;
      const seen = drawn && sees(p.pos.x, p.pos.y, p.pos.z, L), moved = Math.hypot(p.pos.x - g.x, p.pos.z - g.z) + Math.abs(p.pos.y - g.y) * (Math.abs(p.pos.y - g.y) > 1 ? 1 : 0);
      if (g.first) {
        g.first = false; const d = pd(p.pos); W.minted++;
        if (cut) { /* he was there when the picture came up */ } else if (seen) ev("popIn", p, { why: "minted in view" }); else if (d < HEAR && !inCar) ev("near", p, { why: "minted beside you, unseen" });
        else { const ago = inCar ? null : hist(p.pos.x, p.pos.y, p.pos.z, T - MEM); if (ago != null && d < 70) ev("behind", p, { why: "minted where you had just looked, " + ago.toFixed(1) + " s before" }); }
        W.mints.push({ scene: W.scene, t: +T.toFixed(1), d: +d.toFixed(0), at: [+p.pos.x.toFixed(0), +p.pos.y.toFixed(1), +p.pos.z.toFixed(0)], role: p._protRole || p.job, car: inCar });
      } else if (!here) {
        if (cut) { /* gone with the last picture */ } else if (g.drawn && g.seen) ev("popOut", p, { why: "taken away in view" }); else if (Math.hypot(g.x - P.pos.x, g.z - P.pos.z) < HEAR && !g.car) ev("near", p, { why: "gone beside you" });
        else if (g.lastT != null && T - g.lastT < MEM && !g.car && Math.hypot(g.x - P.pos.x, g.z - P.pos.z) < 70) ev("behind", p, { why: "gone " + (T - g.lastT).toFixed(1) + " s after you looked away" });
        guards.delete(p); W.gone++; continue;
      } else {
        if (drawn && !g.drawn && seen) ev("popIn", p, { why: "switched on in view" });
        if (!drawn && g.drawn && g.seen && sees(p.pos.x, p.pos.y, p.pos.z, L)) ev("popOut", p, { why: "switched off in view" });
        const tele = moved > STEP_MAX && !(inCar && g.car) && !cut;
        if (tele && !(inCar !== g.car && moved < 4)) { g.carried = true; const n = pd(p.pos) < HEAR || Math.hypot(g.x - P.pos.x, g.z - P.pos.z) < HEAR; if (g.seen || seen || n) ev("jump", p, { m: +moved.toFixed(1), from: [+g.x.toFixed(1), +g.y.toFixed(1), +g.z.toFixed(1)], why: g.seen || seen ? "seen" : "within hearing" }); else { W.teleports++; W.unseenMoves.push({ t: +T.toFixed(1), who: p.name, m: Math.round(moved) }); } }
        if (seen && g.lastT != null && !g.seen && !inCar && !g.lastCar) { const dt = Math.max(0.05, T - g.lastT), far = Math.hypot(p.pos.x - g.sx, p.pos.z - g.sz); if (far > 3 && g.carried) ev("behind", p, { why: "seen again " + far.toFixed(0) + " m from where he was " + dt.toFixed(1) + " s ago" }); }
      }
      if (!W.logging) { g.carried = false; g.lastT = null; }      // (a scene is being set: whom he saw before it, and where they were carried to with him, is not of this scene)
      else if (seen) { g.carried = false; g.lastT = T; g.sx = p.pos.x; g.sz = p.pos.z; g.lastCar = inCar; }
      g.drawn = drawn; g.seen = seen; g.x = p.pos.x; g.y = p.pos.y; g.z = p.pos.z; g.car = inCar;
    }
  }

  // ================================================================ THE CLOCK
  const byOrder = (a, b) => a.o - b.o || a.i - b.i;
  const W = {
    CBZ, THREE, ctx, P, PA, site, S, city, seat, said, phoneLines, errors, events, guards, blocks, day: 3, dt: 1 / 20, scene: "boot", logging: false, minted: 0, gone: 0, teleports: 0, unseenMoves: [], plans: [], mints: [], pen: false, sees, lens, drive, by: {}, cpu: 0, frames: 0, SEATS, doorOf, crowd: crowdBits, floored,
    get T() { return T; }, _upd: upd, fights,
    det() { const d = CBZ.protection.get("off_republic"); return d ? d.memberPedRefs.filter((q) => q && !q.dead) : []; },
    look(yaw, pitch) { CBZ.cam.yaw = yaw; if (pitch != null) CBZ.cam.pitch = pitch; }, lookAt(x, z) { CBZ.cam.yaw = Math.atan2(P.pos.x - x, P.pos.z - z); },
    tick() {
      const dt = W.dt; T += dt; CBZ.now += dt * 1000; if (CBZ.brain && CBZ.brain.clock) CBZ.brain.clock(T);
      for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= CBZ.now) { const t = timers.splice(i, 1)[0]; try { t.fn(); } catch (e) { errors.push("timer " + e.message); } }
      if (drive.c && P._vehicle === drive.c && drive.pts) { const c = drive.c, q = drive.pts[drive.i]; const dx = q.x - c.pos.x, dz = q.z - c.pos.z, d = Math.hypot(dx, dz), last = drive.i >= drive.pts.length - 1; const v = Math.min(drive.want, last ? Math.sqrt(2 * 5 * d) : 99); drive.v += Math.max(-8 * dt, Math.min(5 * dt, v - drive.v)); const st = Math.min(d, drive.v * dt); if (d > 0.05) { c.pos.x += dx / d * st; c.pos.z += dz / d * st; let a = Math.atan2(dx, dz) - c.heading; a = Math.atan2(Math.sin(a), Math.cos(a)); c.heading += Math.max(-1.6 * dt, Math.min(1.6 * dt, a)); c.group.rotation.y = c.heading; } if (d < (last ? 0.4 : 4)) { if (last) { drive.pts = null; drive.v = 0; } else drive.i++; } c.v = drive.v; }
      if (P._vehicle) { P.pos.set(P._vehicle.pos.x, 0.3, P._vehicle.pos.z); P.speed = Math.abs(P._vehicle.v || 0); }
      placeCamera();
      const t0 = process.hrtime.bigint();
      for (const u of upd.sort(byOrder)) { const q0 = process.hrtime.bigint(); try { u.fn(dt); } catch (e) { const m = u.o + " " + (e.stack || e).toString().split("\n").slice(0, 3).join(" < "); if (errors.length < 40) errors.push(m); } W.by[u.o] = (W.by[u.o] || 0) + Number(process.hrtime.bigint() - q0) / 1e6; }
      if (CBZ.presidentOffice && CBZ.presidentOffice._walkers) CBZ.presidentOffice._walkers(dt);
      W.cpu += Number(process.hrtime.bigint() - t0) / 1e6; W.frames++;
      placeCamera();
      for (const a of alw.sort(byOrder)) if (a.o === 95.5) a.fn(dt);
      observe();
    },
    run(sec, fn) { const n = Math.round(sec / W.dt); for (let i = 0; i < n; i++) { const r = fn ? fn(i * W.dt) : null; if (r) return i * W.dt; W.tick(); } return null; },
    until(sec, fn) { const n = Math.round(sec / W.dt); for (let i = 0; i < n; i++) { if (fn()) return i * W.dt; W.tick(); } return null; },
    // the player walks a list of points at `speed`, looking where he goes (or where `eyes` says)
    walk(pts, speed, eyes) { for (const q of pts) { let g = 0; while (g++ < 4000) { const dx = q.x - P.pos.x, dz = q.z - P.pos.z, d = Math.hypot(dx, dz); if (d < 0.12) break; const st = Math.min(d, speed * W.dt); P.pos.x += dx / d * st; P.pos.z += dz / d * st; const y = q.y != null && d < 1 ? null : null; void y; let gy = 0; try { gy = CBZ.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.4); } catch (e) { gy = q.y || 0; } if (isFinite(gy)) P.pos.y = gy; P.speed = speed; const h = Math.atan2(dx, dz); pg.rotation.y = h; if (eyes) eyes(h); else { let a = h + Math.PI - CBZ.cam.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); CBZ.cam.yaw += Math.max(-4 * W.dt, Math.min(4 * W.dt, a)); } W.openDoors(); W.tick(); } } P.speed = 0; },
    turnTo(yaw, sec) { const y0 = CBZ.cam.yaw; let a = yaw - y0; a = Math.atan2(Math.sin(a), Math.cos(a)); W.run(sec, (t) => { CBZ.cam.yaw = y0 + a * Math.min(1, (t + W.dt) / sec); }); CBZ.cam.yaw = yaw; },
    openDoors() { if (CBZ.presidentOffice && CBZ.presidentOffice.openDoorAt) CBZ.presidentOffice.openDoorAt(P.pos.x, P.pos.z, P.pos.y, 1.8); },
    counts(sc) { const c = { popIn: 0, popOut: 0, jump: 0, near: 0, behind: 0 }; for (const e of events) if (!sc || e.scene === sc) c[e.kind]++; return c; },
  };
  quiet(() => { try { PZ._buildRoom(); } catch (e) { errors.push("sit room " + e.message); } });
  CBZ.markCollidersDirty();
  // a way planned through the house is a hitch: how many, once the run is ten seconds old
  { const O = CBZ.presidentOffice, f = O.houseRoute; O.houseRoute = function () { const t0 = process.hrtime.bigint(), r = f.apply(this, arguments); if (W.logging && T > 10) W.plans.push(+(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1)); return r; }; }
  placeCamera();
  return W;
}
