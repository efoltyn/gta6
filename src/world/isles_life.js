/* ============================================================
   world/isles_life.js — WHY YOU ARE ON THE ISLES, and what they remember.

   You came by sea, in your own boat, and she is out of the water with a hole
   in her side. That is the first thing you see: her, the stack of boards by
   the chandlery, the harbor behind her with the fishing boat coming home, and
   the far islands past the light. Four boards nailed over the hole and she is
   lowered back in; from then on she is yours, with a deck that carries goods
   (world/isles_goods.js) between islands that want different things
   (world/isles_harbor.js). The timber was not free: Amos, who hauled her out,
   is owed for it, and he takes her back up on his stand if he is not paid.

   THIS FILE
     the story's state and its save (isles_save.js writes snapshot())
     YOUR BOAT      on the stand (boards, hammer, davit) and at sea (a real
                    drivable hull of city/vehicles.js with goods on her deck)
     THE FOLK       people with a name, a place, a day and a memory: a body
                    from CBZ.islandPeople walked by a script (a generator),
                    let go to the town's own brain the moment something real
                    happens to him, and picked up again when it is over
     WHAT YOU WEAR  a fisherman's oilskins the first time you land

   API  CBZ.islesLife
     .state()                 the saved record (live)
     .start(A)                where you stand on a new start or a respawn
     .folk(def)               a person: { id, name, gender, outfit, isle,
                              at(h), from, *day(p), greet(p, m), verb(p) }
     .person(id) .persons()
     .walk .wait .lift .put .say   the script's words (generators)
     .mem(id) .like(id, n) .knows(id, tag, set)
     .boat                    { body(), here(), afloat(), deck(), load... }
     .onIsle(enter, exit)     called when an island comes into force
     .snapshot() .restore(s)
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.islesGoods) return;
  const THREE = window.THREE, g = CBZ.game, MODE = "archipelago", G = CBZ.islesGoods;
  const M = CBZ.islesMoves || null;
  const HOME = "port-royal", BOARDS = 4, TIMBER = 120, TOW = 40, HULL = "skiff", HULL_NAME = "Coastline Skiff 18";
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, ease = G.ease, wrap = G.wrap;
  function on() { return g.mode === MODE; }
  function arena() { const A = CBZ.surv && CBZ.surv.arena; return on() && A && A.root && A.id ? A : null; }
  function hour() { return CBZ.islandFit && CBZ.islandFit.hour ? CBZ.islandFit.hour() : 12; }
  function days() { return CBZ.dayTime ? CBZ.dayTime() : 0; }
  function sfx(n, o) { if (CBZ.sfx) { try { CBZ.sfx(n, o); } catch (e) {} } }
  function near(x, z, r) { const P = CBZ.player && CBZ.player.pos; return !!P && (P.x - x) * (P.x - x) + (P.z - z) * (P.z - z) < r * r; }
  function dist(x, z) { const P = CBZ.player.pos; return Math.hypot(P.x - x, P.z - z); }
  function unseen(x, y, z) { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen({ x: x, y: y, z: z }); }
  function hidden(x, y, z) { return !CBZ.unseen || CBZ.unseen({ x: x, y: y, z: z, r: 3, h: 2 }); }      // (a hull, a stack)
  function pay(n) {
    n = Math.round(n); if (n <= 0) return true;
    if ((g.cash | 0) < n) return false;
    if (CBZ.city && CBZ.city.spend) { if (CBZ.city.spend(n) === false) return false; } else g.cash -= n;
    sfx("coin"); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true;
  }
  function earn(n) { n = Math.round(n); if (n <= 0) return; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else g.cash = (g.cash | 0) + n; sfx("coin"); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
  function save(why) { if (CBZ.islesSave && CBZ.islesSave.save) { try { CBZ.islesSave.save(why); } catch (e) {} } }

  /* ---- THE RECORD --------------------------------------------------------- */
  function fresh() { return { v: 1, boat: { st: "hole", boards: 0, island: HOME, x: 0, z: 0, h: 0, deck: [] }, owed: TIMBER, due: null, mem: {}, mkt: {}, lost: null, loose: {}, pots: [], his: {}, trips: 0, dressed: false, blew: -9 }; }
  let S = fresh();
  function num(v, d) { return typeof v === "number" && isFinite(v) ? v : d; }
  function snapshot() {
    keepLoose(); track();
    return JSON.parse(JSON.stringify(S));
  }
  function restore(s) {
    // (what stands on the quay was built from the other record: it is taken down here and built again from this one on the next frame)
    if (live) { const c = B.car; leave(); if (c && !(CBZ.player && CBZ.player._vehicle === c)) adrift(c); }
    S = fresh();
    if (!s || s.v !== 1) return;
    const b = s.boat || {};
    S.boat.st = b.st === "sea" || b.st === "held" ? b.st : "hole"; S.boat.boards = clamp(b.boards | 0, 0, BOARDS);
    S.boat.island = typeof b.island === "string" ? b.island : HOME; S.boat.x = num(b.x, 0); S.boat.z = num(b.z, 0); S.boat.h = num(b.h, 0);
    S.boat.deck = (Array.isArray(b.deck) ? b.deck : []).filter(function (d) { return d && G.GOODS[d.k] && d.i >= 0 && d.i < SLOTS.length; }).map(function (d) { return { k: d.k, i: d.i | 0, q: num(d.q, 0) }; });
    S.pots = (Array.isArray(s.pots) ? s.pots : []).filter(function (p) { return p && typeof p.i === "string" && isFinite(p.x) && isFinite(p.z) && isFinite(p.t); }).slice(0, 12).map(function (p) { return { i: p.i, x: +p.x, z: +p.z, t: +p.t, n: p.n | 0 }; });
    S.his = s.his && typeof s.his === "object" ? s.his : {};
    S.owed = Math.max(0, num(s.owed, 0)); S.due = s.due == null ? null : num(s.due, null); S.trips = s.trips | 0; S.blew = num(s.blew, -9); S.dressed = !!s.dressed;
    S.mem = s.mem && typeof s.mem === "object" ? s.mem : {}; S.mkt = s.mkt && typeof s.mkt === "object" ? s.mkt : {}; S.lost = s.lost && typeof s.lost === "object" ? s.lost : null; S.loose = s.loose && typeof s.loose === "object" ? s.loose : {};
  }
  function mem(id) { return S.mem[id] || (S.mem[id] = { like: 0, t: {} }); }
  function like(id, n) { const m = mem(id); m.like = clamp((m.like || 0) + n, -10, 10); return m.like; }
  function knows(id, tag, set) { const m = mem(id); if (!m.t) m.t = {}; if (set !== undefined) { if (set === null) delete m.t[tag]; else m.t[tag] = set; } return m.t[tag]; }

  // what you owe somebody besides Amos's timber: for what he saw you take
  function debt(id, add) { const n = (knows(id, "debt") | 0) + (add | 0); if (add) knows(id, "debt", n > 0 ? n : null); return Math.max(0, n); }
  function settle(p) {
    const n = debt(p.id); return n ? { label: "Pay $" + n, go: function () { if (!pay(n)) { say(p, "All of it.", { act: "refuse" }); return; } debt(p.id, -n); like(p.id, 3); say(p, "Do not do it again.", { act: "tell" }); save("debt"); } } : null;
  }

  // what you left standing about on this island is still there when you come back
  function keepLoose() {
    if (!live) return;                                  // (the island the things stand on: on the way out the arena is already the next one, or the sea)
    const L = [];
    for (const it of G.items()) { if (it.own !== "mine" || it.held || it.on || it.fall || it.gone) continue; G.settle(it); L.push([it.kind, +it.x.toFixed(2), +it.y.toFixed(2), +it.z.toFixed(2), +it.obj.rotation.y.toFixed(2), it.q || 0]); if (L.length >= 30) break; }
    S.loose[live.id] = L;
  }

  /* ======================================================================
     THE FOLK
     ====================================================================== */
  const FOLK = [];
  function person(id) { for (const p of FOLK) if (p.id === id) return p; return null; }
  function folk(def) {
    // (his places are read when they are needed: `from` is a getter, and is copied as one)
    const p = Object.defineProperties({ ped: null, it: null, off: 0, said: -99, gone: false, lines: 0, hp: 0 }, Object.getOwnPropertyDescriptors(def));
    p.walkV = p.walkV || 1.35;
    FOLK.push(p);
    return p;
  }
  function deadKey(p) { return "folk:" + p.id; }
  function isDead(p) { const D = g.isleDead || {}, d = D[deadKey(p)]; return d != null && days() - d < 7; }
  function say(p, text, o) {
    const who = p && p.ped ? p.ped : p; if (!who || !text) return false;
    p.lines++; p.said = days();
    return CBZ.speech ? CBZ.speech.say(who, text, Object.assign({ force: true, to: CBZ.player }, o || {})) : false;
  }
  function body(p, x, z, yaw) {
    const ped = CBZ.islandPeople && CBZ.islandPeople.spawnAt(x, z, { name: p.name, gender: p.gender, job: p.job || "harbor hand", outfit: p.outfit, rigSeed: seed(p.id), archetype: "worker", armed: false, aggr: 0.2, cash: 20 + (seed(p.id) % 60) });
    if (!ped) return null;
    ped.controlled = true; ped._navOk = false; ped._folk = p; ped.job = p.job || ped.job;
    if (ped.group) ped.group.rotation.y = yaw || 0;
    p.ped = ped; p.hp = ped.hp; p.it = null; p.load = null;
    return ped;
  }
  // (the street holds a body made in your view back until you look away. Whoever was there before you came is simply there)
  function show(p) { const q = p.ped; if (q && q._spawnHidden) { q._spawnHidden = false; if (q.group) q.group.visible = true; } }
  function seed(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // something real happened to him: he is the town's until it is over
  function upset(q) { return q.dead || (q.ko || 0) > 0 || q.surrender || q.rage || q.restraint || q.hostage || (q.alarmed || 0) > 0 || (q.npcWanted | 0) > 0 || (q.char && q.char.handsUp); }
  function release(p, secs) {
    const q = p.ped; quit(p); p.off = secs || 25;
    if (!q) return;
    if (G.holding(q)) G.drop(q);
    idle(q);
    // a man in a boat stays in the boat, whatever he thinks of you: he has the water all round him
    if (q._npcAttached && !(p.held && !q.dead) && CBZ.npcLife) { CBZ.npcLife.detach(q, { parent: root(), state: "walk" }); if (M) M.stand(q); }
    if (!q.dead && !q._npcAttached && CBZ.cityErrand) CBZ.cityErrand.free(q);
  }
  // a script is ended, not forgotten: its own clean-up runs (a hand let go of the stone, a hammer put away)
  function quit(p) { const it = p.it; p.it = null; if (it && it.return) { try { it.return(); } catch (e) {} } }
  function idle(q) { const ch = q && q.char; if (!ch) return; ch._nail = ch._mend = ch._crank = ch._over = null; ch.crouch = false; if (/^isle/.test(ch.sitPose || "")) ch.sitPose = null; if (M) { M.drink(ch, null); M.haul(ch, null); } if (/^isle/.test(ch.pose || "") && ch.pose !== "isleLoad") ch.pose = null; if (M) M.hands(ch); }
  function letGone(p) { if (!p.ped) return; quit(p); idle(p.ped); if (p.ped.char) p.ped.char._deck = false; if (p.ped._npcAttached && CBZ.npcLife) CBZ.npcLife.detach(p.ped, { parent: root() }); if (G.holding(p.ped)) { const it = G.holding(p.ped); G.letGo(p.ped); G.remove(it); } if (CBZ.islandPeople) CBZ.islandPeople.despawn(p.ped); p.ped = null; p.it = null; }

  /* ---- A SCRIPT'S WORDS --------------------------------------------------- */
  function order(q, x, z, v, stop, face) { q.controlled = true; q.state = v > 0 ? "walk" : "idle"; q.pause = 0; q.path = null; q.finalGoal = null; q.moveOrder = { x: x, z: z, speed: v, stop: stop, face: face == null ? null : face, leg: false, t: CBZ.now || 1 }; }
  function* walk(p, x, z, o) {
    o = o || {}; const q0 = p.ped; let still = 0, px = q0.pos.x, pz = q0.pos.z;
    for (;;) {
      const q = p.ped, d = Math.hypot(q.pos.x - x, q.pos.z - z);
      if (d <= (o.stop || 0.3)) break;
      const it = G.holding(q), v = (o.v || p.walkV) * (it ? clamp(1.05 - it.spec.kg / 95, 0.6, 1) : 1);
      order(q, x, z, v, Math.min(0.25, (o.stop || 0.3) * 0.8), null);
      const dt = yield;
      still = Math.hypot(q.pos.x - px, q.pos.z - pz) < 0.2 * v * dt ? still + dt : Math.max(0, still - dt); px = q.pos.x; pz = q.pos.z;
      if (still > 0.3 && d < (o.stop || 0.3) + 0.3) break;                          // (as near as his feet will put him)
      if (still > 3) { still = 0; if (o.give !== false) break; }
    }
    if (o.face != null) yield* wait(p, 0.25, o.face);
  }
  function* path(p, pts, o) { for (let i = 0; i < pts.length; i++) yield* walk(p, pts[i][0], pts[i][1], Object.assign({ stop: i < pts.length - 1 ? 0.8 : 0.3 }, o || {})); }
  function* wait(p, secs, face, until) {
    const q = p.ped; if (typeof face === "function") { until = face; face = null; }
    for (let t = 0; t < secs;) { if (!q._npcAttached) order(q, q.pos.x, q.pos.z, 0, 0.6, face); if (until && until()) return true; t += yield; }
    return false;
  }
  function* pose(p, name, secs, face, until) { const ch = p.ped.char; if (ch) ch.pose = name; yield* wait(p, secs, face, until); if (ch && ch.pose === name) ch.pose = null; }
  function* lift(p, it, o) {
    const q = p.ped; if (!it || it.gone || it.held) return false;
    G.settle(it);
    if (!(o && o.stay)) { const dx = it.x - q.pos.x, dz = it.z - q.pos.z, d = Math.hypot(dx, dz) || 1, gap = 0.42 + it.spec.d / 2; yield* walk(p, it.x - dx / d * gap, it.z - dz / d * gap, { stop: 0.16 }); }
    if (it.gone || it.held || !G.lift(q, it, o)) return false;
    while (G.busy(q)) { if (!q._npcAttached) order(q, q.pos.x, q.pos.z, 0, 0.6, Math.atan2(it.x - q.pos.x, it.z - q.pos.z)); yield; }
    return G.holding(q) === it;
  }
  function* put(p, spot, o) {
    const q = p.ped; if (!G.holding(q) || !G.put(q, spot, o)) return false;
    while (q.char && q.char._load) { if (!q._npcAttached) order(q, q.pos.x, q.pos.z, 0, 0.6, Math.atan2(spot.x - q.pos.x, spot.z - q.pos.z)); yield; }
    return true;
  }

  /* His day is done: home to his door, and in when nobody watches it. He comes
     out again when there is somewhere he should be. */
  function* home(p, pts) {
    if (pts) yield* path(p, pts);
    const f = p.from; if (f) yield* walk(p, f.x, f.z, { stop: 1 });
    p.inside = true;
    while (!(p.at && p.at(hour(), p))) yield* wait(p, 1.5);
    p.inside = false;
  }

  function hearsYou(p, r) { const q = p.ped, P = CBZ.player; return !!(q && P && !P.dead && !P.driving && Math.hypot(P.pos.x - q.pos.x, P.pos.z - q.pos.z) < (r || 3.4) && Math.abs(P.pos.y - q.pos.y) < 2.2); }
  let greetT = 0;
  function tickFolk(A, dt) {
    const h = hour(); greetT -= dt;
    for (const p of FOLK) {
      if (p.isle && p.isle !== A.id) { if (p.ped) letGone(p); continue; }
      let q = p.ped;
      if (q && q.dead) { release(p, 0); (g.isleDead || (g.isleDead = {}))[deadKey(p)] = days(); p.ped = null; like(p.id, -10); save("folk"); continue; }
      if (q && (q._gone || !q.group || !q.group.parent)) { p.ped = null; p.it = null; q = null; }
      const spot = p.at ? p.at(h, p) : null;
      if (!q) {
        if (!spot || p.held || isDead(p) || !near(spot.x, spot.z, 170)) continue;
        if ((p.tryT = (p.tryT || 0) - dt) > 0) continue; p.tryT = 0.6 + (seed(p.id) % 10) * 0.05;
        // he is there already when you come; where you would see him appear he comes down the street
        const early = ageT < 4, y = G.floorY(spot.x, spot.z, 3);
        if (early || unseen(spot.x, y, spot.z)) { body(p, spot.x, spot.z, spot.yaw); if (early) show(p); }
        else if (p.from && unseen(p.from.x, 1, p.from.z)) body(p, p.from.x, p.from.z, 0);
        if (p.ped && p.wake) p.wake(p);
        continue;
      }
      if (!near(q.pos.x, q.pos.z, 260) && unseen(q.pos.x, q.pos.y, q.pos.z) && !p.held) { letGone(p); continue; }
      if (p.inside && !spot && unseen(q.pos.x, q.pos.y, q.pos.z)) { p.inside = false; letGone(p); continue; }
      if (p.off > 0) { p.off -= dt; if (upset(q)) p.off = Math.max(p.off, 12); if (p.off <= 0) { q.controlled = true; q.path = null; q.fear = 0; } continue; }
      if (upset(q) || (q.hp != null && q.hp < p.hp - 0.5)) { if (q.hp < p.hp) like(p.id, -4); p.hp = q.hp; if (p.onUpset) p.onUpset(p); release(p, 25); continue; }
      p.hp = q.hp;
      if (!p.it) p.it = p.day(p, h);
      p.now = dt;
      let r = null;
      try { r = p.it.next(dt); } catch (e) { console.error("[isles folk " + p.id + "]", e); p.it = null; p.off = 20; continue; }
      if (r.done) p.it = null;
      if (greetT <= 0 && p.greet && hearsYou(p, 3.6) && (days() - (p.met || -1)) > 0.022) {
        const m = mem(p.id), n = debt(p.id), line = n ? "You owe me $" + n + "." : p.greet(p, m);
        if (line) { p.met = days(); m.met = Math.floor(days()); greetT = 2.4; say(p, line); if (p.after) { const f = p.after; p.after = null; f(p); } }
      }
    }
  }

  // a word you can say to one of them, on the card
  const _fl = [];
  if (CBZ.islandFit && CBZ.islandFit.fixtures) CBZ.islandFit.fixtures("isle-folk", {
    prio: 11, look: false,
    list: function () {
      _fl.length = 0; if (!arena() || G.holding(G.me())) return null;
      for (const p of FOLK) { const q = p.ped; if (!q || p.off > 0 || !near(q.pos.x, q.pos.z, 3)) continue; const v = settle(p) || (p.verb && p.verb(p)); if (!v) continue; const f = p._f || (p._f = {}); f.x = q.pos.x; f.z = q.pos.z; f.p = p; f.v = v; _fl.push(f); }
      return _fl.length ? _fl : null;
    },
    reach: function () { return 2.6; }, dot: function () { return 0.4; }, name: function (f) { return f.p.name; },
    verbs: [{ id: "isle-folk-word", slot: "e", prio: 18, label: function (f) { return f.v.label; }, onSelect: function (f) { f.v.go(f.p); } }],
  });

  /* ======================================================================
     TOOLS IN THE HAND: a hammer on a nail, a crank on its shaft
     ====================================================================== */
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Vector3(), _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0), _mx = new THREE.Matrix4(), _r = new THREE.Vector3();
  let hammerG = null;
  function hammer() {
    if (!hammerG) hammerG = G.merge([G.cyl(0.013, 0.017, 0.31, 7, 0x9a6b3a, 0, -0.155, 0), G.box(0.032, 0.036, 0.075, 0x4a4e54, 0, 0.004, 0.012), G.cyl(0.020, 0.020, 0.03, 8, 0x5b6068, 0, 0.004, 0.062, Math.PI / 2)]);
    const m = new THREE.Mesh(hammerG, G.material()); m.castShadow = true; m.userData.dynamic = true; m.name = "isle-hammer"; return m;
  }
  /* The head goes to the nail along its normal; the handle hangs from the
     head to the fist and tips back as it is raised. N = { at, n, u, m, rest } */
  function swing(ch, N, dt) {
    const yaw = Math.atan2(-N.n.x, -N.n.z);
    _r.set(-Math.cos(yaw), 0, Math.sin(yaw));                                       // his right as he faces it
    const u = N.u;
    _a.copy(N.at).addScaledVector(N.n, 0.045 + 0.30 * u).addScaledVector(_y, 0.30 * u);
    _d.set(0, -0.62, 0).addScaledVector(_r, 0.62).addScaledVector(N.n, 0.30 + 0.85 * u).normalize();          // head -> fist
    if (N.m) {
      N.m.visible = true; N.m.position.copy(_a);
      _b.copy(_d).negate(); _n.copy(N.n).negate(); _n.addScaledVector(_b, -_n.dot(_b)).normalize(); _m.crossVectors(_b, _n);
      _mx.makeBasis(_m, _b, _n); N.m.quaternion.setFromRotationMatrix(_mx); N.m.updateMatrixWorld(true);
    }
    const A = CBZ.charArmTo; if (!A || !A.plant || !ch) return;
    _b.copy(_a).addScaledVector(_d, 0.25);
    _n.copy(N.n).negate(); _n.addScaledVector(_d, -_n.dot(_d)).normalize(); _m.crossVectors(_d, _n); if (_m.dot(_r) + _m.y < 0) _m.negate();
    A.plant(ch, _b, "r", _m, _n, 1 - Math.exp(-26 * dt), "grip");
    if (N.rest) { _m.copy(N.n); A.plant(ch, N.rest, "l", _m, _y, 1 - Math.exp(-14 * dt), "plant"); }
    ch._ikPose = ch.pose || ch._ikPose;
  }
  const stoop = function (ch, dt, bob, lean, yaw, nod) { G.trunk(ch, dt, bob, lean, yaw, nod, 12); };
  const POSES = CBZ.charPoses;
  if (POSES && !POSES.isleNail) {
    G.whole("isleNail", function (ch, dt) { const N = ch._nail; if (!N || !ch.body) return; stoop(ch, dt, N.low || 0, (N.lean || 0.14) - 0.10 * N.u, 0.16 * N.u, 0.16); swing(ch, N, dt); N.posed = 1; });
    // a crank on a post: the fist goes round, the shoulder and the back go with it
    G.whole("isleCrank", function (ch, dt) {
      const K = ch._crank; if (!K || !ch.body) return; const s = Math.sin(K.a), c = Math.cos(K.a);
      stoop(ch, dt, -0.05 - 0.05 * (1 - c) * 0.5, 0.20 - 0.10 * c, 0.10 * s, 0.10);
      const A = CBZ.charArmTo; if (!A || !A.plant) return;
      _b.copy(K.hand); _d.copy(K.axis); _n.set(-K.axis.z, 0, K.axis.x); _m.set(0, 1, 0);
      A.plant(ch, _b, "r", _m, _n, 1 - Math.exp(-24 * dt), "grip");
      if (K.post) A.plant(ch, K.post, "l", _a.copy(K.axis), _y, 1 - Math.exp(-12 * dt), "plant");
      ch._ikPose = "isleCrank";
    });
    // an arm out at something far off
    POSES.islePoint = function (ch, dt) {
      const P = ch.parts, J = ch.low || {}, k = 1 - Math.exp(-9 * dt); if (!P || !P.ra) return;
      P.ra.rotation.x += (-1.42 - P.ra.rotation.x) * k; P.ra.rotation.z += (-0.06 - P.ra.rotation.z) * k; if (J.ra) J.ra.rotation.x += (-0.06 - J.ra.rotation.x) * k;
      if (P.la) { P.la.rotation.x += (0.04 - P.la.rotation.x) * k; P.la.rotation.z += (0.10 - P.la.rotation.z) * k; } if (J.la) J.la.rotation.x += (-0.25 - J.la.rotation.x) * k;
    };
    // both arms up and crossing, for somebody a long way off
    G.whole("isleWave", function (ch, dt) {
      const P = ch.parts, J = ch.low || {}, k = 1 - Math.exp(-14 * dt), t = (CBZ.now || 0) / 1000, w = Math.sin(t * 4.6); if (!P || !P.ra || !P.la) return;
      P.ra.rotation.x += (-2.75 - P.ra.rotation.x) * k; P.la.rotation.x += (-2.75 - P.la.rotation.x) * k; P.ra.rotation.z += (-0.30 - 0.42 * w - P.ra.rotation.z) * k; P.la.rotation.z += (0.30 + 0.42 * w - P.la.rotation.z) * k;
      if (J.ra) J.ra.rotation.x += (-0.18 - J.ra.rotation.x) * k; if (J.la) J.la.rotation.x += (-0.18 - J.la.rotation.x) * k;
      if (ch.body) stoop(ch, dt, 0.012 * Math.sin(t * 9.2), -0.05, 0, -0.10);
    });
    // a net on its line: the left hand holds the mesh, the right takes the needle through it, draws the twine out and knots it
    POSES.isleMend = function (ch, dt) {
      const N = ch._mend; if (!N || !ch.body) return; N.t += dt; const c = (N.t % 2.6) / 2.6, A = CBZ.charArmTo; if (!A || !A.plant) return;
      const pull = c < 0.30 ? 0 : c < 0.52 ? ease((c - 0.30) / 0.22) : c < 0.66 ? 1 : 1 - ease((c - 0.66) / 0.34), dip = c < 0.30 ? Math.sin(c / 0.30 * Math.PI) : 0;
      if (Math.floor(N.t / 2.6) !== N.n) { N.n = Math.floor(N.t / 2.6); N.dx = (((N.n * 7) % 5) - 2) * 0.05; N.dy = (((N.n * 3) % 4) - 1.5) * 0.045; }
      const yaw = N.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;            // forward; his right
      _a.set(N.x + rx * N.dx, N.y + N.dy, N.z + rz * N.dx);
      _b.set(_a.x + rx * (0.05 + 0.30 * pull) - fx * (0.02 + 0.16 * pull) + fx * 0.05 * dip, _a.y + 0.14 * pull - 0.02 * dip, _a.z + rz * (0.05 + 0.30 * pull) - fz * (0.02 + 0.16 * pull) + fz * 0.05 * dip);
      _n.set(rx * 0.6, 0.55, rz * 0.6).normalize(); _d.set(fx, 0, fz);
      A.plant(ch, _b, "r", _n, _d, 1 - Math.exp(-16 * dt), "card");
      _b.set(_a.x - rx * 0.13, _a.y - 0.03, _a.z - rz * 0.13); _n.set(-rx * 0.8, 0.3, -rz * 0.8).normalize();
      A.plant(ch, _b, "l", _n, _d, 1 - Math.exp(-12 * dt), "grip");
      ch._ikPose = ch.sitPose || ch.pose || "isleMend"; if (ch.neck) ch.neck.rotation.x += (0.26 - ch.neck.rotation.x) * (1 - Math.exp(-6 * dt));
    };
  }

  /* ======================================================================
     YOUR BOAT
     ====================================================================== */
  // where a crate stands in her, in the hull's own frame: between the thwarts,
  // a second row on the first, one forward (+z is the bow)
  const SLOTS = [
    { x: -0.31, y: 0.145, z: 0.76 }, { x: 0.31, y: 0.145, z: 0.76 }, { x: 0.36, y: 0.145, z: -0.52 },
    { x: -0.31, z: 0.76, over: 0 }, { x: 0.31, z: 0.76, over: 1 }, { x: 0.36, z: -0.52, over: 2 },
  ];
  const B = { model: null, car: null, items: new Array(SLOTS.length).fill(null), sites: null, boards: [], hole: null, stand: null, cols: null, davit: null, job: null, nail: null, x: 0, y: 0, z: 0, yaw: Math.PI / 2, quay: null };

  // the harbor as it was planned (quay, jetties, light): the island's own record. The arena's `harbour` is only what was built on it
  function harbourOf(A) { const I = A && (A.island || (CBZ.island && CBZ.island.arena === A ? CBZ.island : null)), H = I && I.harbour; return H && H.quay ? H : null; }
  function quayOf(A) { const H = harbourOf(A); return H ? H.quay : null; }
  function site(A) { const q = quayOf(A); return q ? { q: q, top: q.top, x: q.x0 + 48, z: q.z1 - 5.6, wz: q.z1 + 2.15, px: q.x0 + 51.6, pz: q.z1 - 1.75, stackX: q.x0 + 57.6, stackZ: q.z1 - 12.4, sawX: q.x0 + 41.4, sawZ: q.z1 - 7.6 } : null; }

  // the hull she is, with her hole and whatever is nailed over it
  const _ray = new THREE.Raycaster();
  function hullSites(model) {
    // measured on her own skin: rays from the +X side (the side the hole is in)
    if (B.sites) return B.sites;
    const hit = function (y, z) {
      _ray.set(_a.set(3, y, z), _d.set(-1, 0, 0)); _ray.far = 4;
      const L = _ray.intersectObject(model, true); for (const h of L) { if (!h.face || !h.object.visible) continue; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.x < 0) n.negate(); if (n.x < 0.3) continue; return { p: h.point.clone(), n: n }; }
      return { p: new THREE.Vector3(0.93, y, z), n: new THREE.Vector3(1, 0, 0) };
    };
    const old = model.parent, pos = model.position.clone(), rot = model.rotation.clone(); if (old) old.remove(model); model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.updateMatrixWorld(true);
    const Z = 0.12, rows = [0.10, 0.245, 0.39, 0.535], S2 = [];
    for (let i = 0; i < BOARDS; i++) {
      const a = hit(rows[i], Z - 0.52), b = hit(rows[i], Z + 0.52), c = hit(rows[i], Z);
      const along = b.p.clone().sub(a.p).normalize(), n = c.n.clone().add(a.n).add(b.n).normalize(); n.addScaledVector(along, -n.dot(along)).normalize();
      const w = new THREE.Vector3().crossVectors(along, n).normalize(), m = new THREE.Matrix4().makeBasis(along, n, w), mid = a.p.clone().add(b.p).multiplyScalar(0.5); if (mid.x < c.p.x) mid.x = c.p.x;
      S2.push({ p: mid.addScaledVector(n, 0.004), q: new THREE.Quaternion().setFromRotationMatrix(m), n: n, along: along, skew: (CBZ.hash01 ? CBZ.hash01(i, 3, 77) - 0.5 : 0) * 0.05 });
    }
    // the hole: a torn edge laid on the skin, and the bent lips of it
    const ring = [], R = [0.36, 0.27, 0.40, 0.25, 0.38, 0.30, 0.42, 0.26, 0.35, 0.29, 0.39, 0.28];
    for (let i = 0; i < R.length; i++) { const t = i / R.length * Math.PI * 2, y = clamp(0.32 + Math.sin(t) * R[i] * 0.62, 0.03, 0.60), h = hit(y, Z + Math.cos(t) * R[i]); ring.push(h.p.addScaledVector(h.n, 0.006)); }
    const mid = hit(0.32, Z), pos3 = [], col = [], put3 = function (v, c) { pos3.push(v.x, v.y, v.z); col.push(c, c, c * 1.05); };
    mid.p.addScaledVector(mid.n, 0.006);
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; put3(mid.p, 0.012); put3(b, 0.02); put3(a, 0.02); }
    for (let i = 0; i < ring.length; i += 2) { const a = ring[i], b = ring[(i + 1) % ring.length], t = a.clone().add(b).multiplyScalar(0.5).lerp(mid.p, 0.30).addScaledVector(mid.n, 0.075); put3(a, 0.42); put3(b, 0.36); put3(t, 0.58); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos3, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
    geo._shared = true;
    model.position.copy(pos); model.rotation.copy(rot); if (old) old.add(model); model.updateMatrixWorld(true);
    let mat = B.holeMat; if (!mat) { mat = B.holeMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); mat._shared = true; }
    B.sites = { rows: S2, holeGeo: geo };
    return B.sites;
  }
  let nailG = null;
  function nailMesh() { if (!nailG) { const L = []; for (const x of [-0.62, -0.52, 0.52, 0.62]) L.push(G.cyl(0.0085, 0.0085, 0.006, 6, 0x55585c, x, 0.030, (x * 100 | 0) % 2 ? 0.035 : -0.035)); nailG = G.merge(L); } return new THREE.Mesh(nailG, G.material()); }
  // board i on the hull `h` as it finally lies
  function boardOn(h, i) {
    const s = B.sites.rows[i], m = G.mesh("board"); m.position.copy(s.p); m.quaternion.copy(s.q); m.rotateY(s.skew); m.add(nailMesh()); h.add(m); B.boards[i] = m; return m;
  }
  function dressHull(h) {
    hullSites(h);
    const m = new THREE.Mesh(B.sites.holeGeo, B.holeMat); m.name = "isle-hole"; m.userData.dynamic = true; h.add(m); B.hole = m;
    B.boards.length = 0; for (let i = 0; i < S.boat.boards; i++) boardOn(h, i);
  }
  function hullOf() { if (B.model) return B.model; const c = B.car; return c && c.group ? (c.group.userData && c.group.userData.carVisual) || c.group : null; }

  /* ---- ON THE STAND, AND THE DAVIT THAT PUTS HER IN ------------------------ */
  const ARM = 5.28, HEAD = 4.25;
  function standUp(A) {
    const L = site(A); if (!L || A.id !== HOME) return;
    const grp = B.stand = new THREE.Group(); grp.name = "isle-slip"; grp.userData.dynamic = true; A.root.add(grp);
    const T = L.top, W = 0x7a5c3b, IR = 0x3f4a50, parts = [];
    B.x = L.x; B.z = L.z; B.y = T + 0.28 + 0.47;
    // two trestles under her and the chocks at her bilges
    for (const dx of [-1.35, 1.35]) {
      parts.push(G.box(0.16, 0.14, 1.70, W, L.x + dx, T + 0.40, L.z), G.box(0.20, 0.10, 1.90, 0x6b4f31, L.x + dx, T + 0.05, L.z));
      for (const s of [-1, 1]) { parts.push(G.box(0.12, 0.30, 0.12, W, L.x + dx, T + 0.22, L.z + s * 0.66)); const c = G.box(0.14, 0.34, 0.07, 0x8a6a45, 0, 0, 0); c.rotateX(s * 0.42); c.translate(L.x + dx, T + 0.60, L.z + s * 0.80); parts.push(c); }
    }
    // the davit: a post on its base plate, the winch on the post
    parts.push(G.box(0.72, 0.06, 0.72, IR, L.px, T + 0.03, L.pz), G.cyl(0.12, 0.14, HEAD - 0.1, 12, 0xb8862c, L.px, T + (HEAD - 0.1) / 2, L.pz), G.box(0.26, 0.30, 0.34, IR, L.px, T + 1.02, L.pz + 0.0));
    // the timber: a rack by the chandlery with more boards on it than she needs
    parts.push(G.box(0.10, 0.34, 0.80, W, L.stackX - 0.52, T + 0.17, L.stackZ), G.box(0.10, 0.34, 0.80, W, L.stackX + 0.52, T + 0.17, L.stackZ));
    // Amos's own work: a plank on two sawhorses, and his tool box
    for (const dx of [-0.72, 0.72]) { parts.push(G.box(0.09, 0.09, 0.86, W, L.sawX + dx, T + 0.74, L.sawZ)); for (const s of [-1, 1]) for (const k of [-1, 1]) { const c = G.box(0.06, 0.78, 0.06, W, 0, 0, 0); c.rotateX(s * 0.24); c.rotateZ(k * 0.12); c.translate(L.sawX + dx + k * 0.05, T + 0.37, L.sawZ + s * 0.27); parts.push(c); } }
    parts.push(G.box(2.5, 0.05, 0.24, 0xc7a56d, L.sawX, T + 0.81, L.sawZ + 0.13), G.box(2.3, 0.05, 0.22, 0xb9965c, L.sawX - 0.05, T + 0.81, L.sawZ - 0.14), G.box(0.52, 0.22, 0.26, 0x7c2f25, L.sawX + 1.35, T + 0.11, L.sawZ + 0.62), G.box(0.40, 0.03, 0.03, 0x26282b, L.sawX + 1.35, T + 0.26, L.sawZ + 0.62));
    for (let i = 0; i < 14; i++) parts.push(G.box(0.05 + (i % 3) * 0.02, 0.012, 0.03, 0xdcc08d, L.sawX - 1.1 + ((i * 37) % 23) / 10, T + 0.006, L.sawZ - 0.4 + ((i * 53) % 11) / 10));
    const m = new THREE.Mesh(G.merge(parts), G.material()); m.castShadow = m.receiveShadow = true; m.geometry._shared = false; grp.add(m);
    // the arm that turns, its fall and its hook
    const D = B.davit = { arm: new THREE.Group(), a: 0, drop: 0, hand: null, spin: 0 };
    D.arm.position.set(L.px, T + HEAD, L.pz);
    const arm = new THREE.Mesh(G.merge([G.box(ARM + 0.7, 0.16, 0.13, 0xb8862c, ARM / 2 - 0.25, 0, 0), G.box(0.30, 0.34, 0.30, IR, 0, -0.06, 0), G.cyl(0.10, 0.10, 0.08, 10, IR, ARM, -0.12, 0, Math.PI / 2)]), G.material()); arm.geometry._shared = false; arm.castShadow = true; D.arm.add(arm);
    const line = function () { const k = new THREE.Mesh(chainG(), G.material()); k.userData.dynamic = true; grp.add(k); return k; };
    D.fall = line(); D.s1 = line(); D.s2 = line();
    D.hook = new THREE.Mesh(G.merge([G.box(0.13, 0.20, 0.10, 0xb8862c, 0, 0.10, 0), G.cyl(0.03, 0.03, 0.14, 6, 0x2b2f33, 0, -0.05, 0)]), G.material()); D.hook.geometry._shared = false; grp.add(D.hook);
    D.crank = new THREE.Group(); D.crank.position.set(L.px, T + 1.04, L.pz - 0.24);
    const cr = new THREE.Mesh(G.merge([G.cyl(0.025, 0.025, 0.16, 7, 0x2b2f33, 0, 0, 0, Math.PI / 2), G.box(0.035, 0.25, 0.03, 0x2b2f33, 0, 0.11, -0.08), G.cyl(0.018, 0.018, 0.16, 7, 0x8a6a45, 0, 0.22, -0.16, Math.PI / 2)]), G.material()); cr.geometry._shared = false; D.crank.add(cr); grp.add(D.crank); grp.add(D.arm);
    D.A0 = Math.atan2(-(L.z - L.pz), L.x - L.px); D.A1 = Math.atan2(-(L.wz - L.pz), L.x - L.px); while (D.A1 - D.A0 > Math.PI) D.A1 -= Math.PI * 2; while (D.A1 - D.A0 < -Math.PI) D.A1 += Math.PI * 2;
    D.L = L; D.arm.add(arm); grp.add(D.arm);
    B.cols = [
      { minX: L.px - 0.16, maxX: L.px + 0.16, minZ: L.pz - 0.18, maxZ: L.pz + 0.18, y0: T, y1: T + HEAD, ref: null, noBreach: true },
      { minX: L.sawX - 1.2, maxX: L.sawX + 1.2, minZ: L.sawZ - 0.36, maxZ: L.sawZ + 0.36, y0: T, y1: T + 0.84, ref: null, noBreach: true, noStep: true },
      { minX: L.stackX - 0.75, maxX: L.stackX + 0.75, minZ: L.stackZ - 0.40, maxZ: L.stackZ + 0.40, y0: T, y1: T + 0.62, ref: null, noBreach: true, noStep: true }];
    for (const s of [-1, 1]) for (const dx of [-1.35, 1.35]) B.cols.push({ minX: L.x + dx - 0.1, maxX: L.x + dx + 0.1, minZ: L.z - 0.9, maxZ: L.z + 0.9, y0: T, y1: T + 0.5, ref: null, noBreach: true, noStep: true, _s: s });
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(B.cols);
    // the boards lying there to be taken
    B.rack = []; for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) { const it = G.item("board", { x: L.stackX, y: T + 0.345 + k * 0.032, z: L.stackZ - 0.28 + i * 0.185, yaw: (((i * 7 + k * 3) % 5) - 2) * 0.012, own: "timber", use: useBoard }); it.off = null; B.rack.push(it); }
    rackTops();
    if (S.boat.st !== "sea") hoistOnStand();
    davitPose(0, 0);
  }
  let _chain = null;
  function chainG() { if (!_chain) { _chain = G.merge([G.cyl(0.016, 0.016, 1, 5, 0x2f3438, 0, -0.5, 0)]); } return _chain; }
  function rackTops() { if (!B.rack) return; for (const it of B.rack) { it.under = null; for (const q of B.rack) if (q !== it && !q.gone && !q.held && q.own === "timber" && q.y > it.y + 0.01 && q.y < it.y + 0.05 && Math.abs(q.z - it.z) < 0.06) it.under = q; } }
  function useBoard(it) {
    if (S.boat.st === "sea" || S.boat.boards >= BOARDS) return null;
    return { label: "Take a board", after: function () { it.own = "loose-board"; it.use = null; rackTops(); } };
  }
  function hoistOnStand() {
    if (B.model || !CBZ.marineHulls || !CBZ.marineHulls.build) return;
    const L = site(arena()); if (!L) return;
    let m = null; try { m = CBZ.marineHulls.build(HULL); } catch (e) { console.error("[isles boat]", e); }
    if (!m) return;
    m.userData.dynamic = true; B.model = m; B.stand.add(m); m.position.set(B.x, B.y, B.z); m.rotation.set(0, B.yaw, 0); m.updateMatrixWorld(true);
    dressHull(m);
    B.box = { minX: B.x - 2.7, maxX: B.x + 2.7, minZ: B.z - 0.93, maxZ: B.z + 0.93, y0: L.top + 0.5, y1: B.y + 0.62, ref: null, noBreach: true, noStep: true };
    if (CBZ.colliderAddMany) CBZ.colliderAddMany([B.box]);
  }
  const _h0 = new THREE.Vector3(), _h1 = new THREE.Vector3();
  function strand(m, a, b) { const l = a.distanceTo(b); m.visible = l > 0.02; if (!m.visible) return; m.position.copy(a); _d.copy(b).sub(a).divideScalar(l); m.quaternion.setFromUnitVectors(_h1.set(0, -1, 0), _d); m.scale.set(1, l, 1); }
  /* k: 0 hook idle over the stand, 1 slings on her. Her place follows. */
  function davitPose(turn, k, y) {
    const D = B.davit; if (!D) return; const L = D.L, a = D.A0 + (D.A1 - D.A0) * turn;
    D.arm.rotation.y = a;
    const hx = L.px + Math.cos(a) * ARM, hz = L.pz - Math.sin(a) * ARM, top = L.top + HEAD - 0.16;
    const hy = k > 0 ? (y != null ? y : B.y) + 1.75 : top - 0.55;
    const yy = k > 0 && k < 1 ? (top - 0.55) + (hy - top + 0.55) * k : hy;
    D.hook.position.set(hx, yy, hz); strand(D.fall, _a.set(hx, top, hz), _b.set(hx, yy + 0.18, hz));
    const m = B.model; D.s1.visible = D.s2.visible = false;
    if (m && k >= 1) for (const s of [1, -1]) { _h0.set(0, 0.60, s * 1.95).applyMatrix4(m.matrixWorld); strand(s > 0 ? D.s1 : D.s2, _a.set(hx, yy - 0.10, hz), _h0); }
    return { x: hx, z: hz };
  }
  /* LOWERING HER: somebody on the crank (Amos, or you when he is not there).
     She comes up off the chocks, swings out over the wall, goes down and
     floats; a crank that stops turning stops her where she hangs. */
  function launchTick(dt) {
    const J = B.job; if (!J) return; const D = B.davit, L = D && D.L;
    if (!L || !B.model) { B.job = null; return; }
    const w = J.who, ch = w && w.char, turning = !!(ch && ch._crank && ch.pose === "isleCrank");
    const v = turning ? 1 : 0;
    J.t += dt * v; D.spin += dt * v * 4.2; D.crank.rotation.z = D.spin; D.crank.updateMatrixWorld(true);
    if (ch && ch._crank) { const K = ch._crank; K.a = D.spin; _a.set(0, 0.22, -0.16); K.hand.copy(D.crank.localToWorld(_a)); }
    if (turning && (J.tick = (J.tick || 0) - dt) <= 0) { J.tick = 0.36; if (near(L.px, L.pz, 22)) sfx("click", { dist: Math.hypot(L.px - CBZ.player.pos.x, L.pz - CBZ.player.pos.z), volume: 0.5 }); }
    const t = J.t, m = B.model, sea = CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(L.x, L.wz) : arena().oceanY;
    const k = ease(t / 1.6), up = ease((t - 1.6) / 2.6) * 1.25, turn = ease((t - 4.0) / 4.6), dn = ease((t - 8.4) / 4.6);
    const y = (B.y + up) + (sea - B.y - up) * dn;
    if (t > 1.7 && B.box) { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany([B.box]); B.box = null; }
    const at = davitPose(turn, t < 1.6 ? k : 1, y);
    if (t >= 1.6) { const s = Math.sin(t * 1.7) * 0.025 * (1 - dn); m.position.set(at.x, y, at.z); m.rotation.set(s, B.yaw + Math.sin(t * 0.8) * 0.05 * Math.sin(Math.PI * clamp(turn, 0, 1)), s * 0.6); m.updateMatrixWorld(true); }
    if (dn > 0.93 && !J.wet) { J.wet = true; sfx("splash"); if (CBZ.waterSplashAt) for (const s of [-1.7, 0, 1.7]) CBZ.waterSplashAt(at.x + s, sea, at.z + 0.2 * s, 1.1); }
    if (t >= 13.4) { afloat(at.x, at.z); J.done = true; B.job = null; leaveCrank(w); G.pin = false; }
  }
  function crankSpot() { const L = B.davit && B.davit.L; return L ? { x: L.px + 0.10, z: L.pz - 0.86, yaw: 0 } : null; }
  function takeCrank(who) {
    const L = B.davit && B.davit.L; if (!L || !B.model || S.boat.boards < BOARDS) return false;
    if (!B.job) B.job = { t: 0, who: who };
    B.job.who = who; const ch = who.char; ch._crank = { a: B.davit.spin, hand: new THREE.Vector3(L.px, L.top + 1.25, L.pz - 0.4), axis: new THREE.Vector3(0, 0, -1), post: new THREE.Vector3(L.px + 0.13, L.top + 1.42, L.pz - 0.10) }; ch.pose = "isleCrank"; return true;
  }
  function leaveCrank(who) { const ch = who && who.char; if (ch) { ch._crank = null; if (ch.pose === "isleCrank") { ch.pose = null; if (M) M.hands(ch); } } }

  /* ---- AFLOAT ------------------------------------------------------------- */
  function afloat(x, z) {
    S.boat.st = "sea"; S.boat.island = HOME; S.boat.x = x; S.boat.z = z; S.boat.h = B.yaw; S.boat.deck = [];
    if (S.due == null && S.owed > 0) S.due = days() + 3;
    B.sunk = false; dropModel(); putAfloat(); davitPose(1, 0); if (B.davit) B.davit.back = 1;
    save("boat");
  }
  function dropModel() { if (B.model && B.model.parent) B.model.parent.remove(B.model); B.model = null; if (B.box) { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany([B.box]); B.box = null; } }
  function putAfloat() {
    const A = arena(); if (!A || B.car || !CBZ.cityAddParkedCar || S.boat.island !== A.id) return;
    let c = null; try { c = CBZ.cityAddParkedCar(S.boat.x, S.boat.z, S.boat.h, { force: true, modelName: HULL_NAME }); } catch (e) { console.error("[isles boat]", e); }
    if (!c) return;
    c._world = g.mode; c.owned = true; c._islandCar = true; c._islandBoat = true; c._isleMine = true; c.ai = false;
    if (c.group) c.group.position.set(S.boat.x, CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(S.boat.x, S.boat.z) : A.oceanY, S.boat.z);
    B.car = c; if (CBZ.islandVehicles && CBZ.islandVehicles.addBoat) CBZ.islandVehicles.addBoat(c);
    B.dressed = false;
  }
  // (a hull may be built a frame later than its record: dressed when it is there)
  function dressCar() {
    const c = B.car; if (!c || B.dressed || !c.group || c._deferred) return; const h = hullOf(); if (!h || !h.children.length) return;
    B.dressed = true;
    if (!B.sites) { const m = CBZ.marineHulls.build(HULL); if (m) hullSites(m); }
    if (B.sites) { const m = new THREE.Mesh(B.sites.holeGeo, B.holeMat); m.name = "isle-hole"; h.add(m); for (let i = 0; i < BOARDS; i++) boardOn(h, i); }
    for (let i = 0; i < SLOTS.length; i++) B.items[i] = null;
    for (const d of S.boat.deck) { const it = G.item(d.k, Object.assign({ on: h, own: "mine", use: useDeck, q: d.q || 0 }, slotAt(d.i, G.GOODS[d.k]))); it.slot = d.i; B.items[d.i] = it; }
    stackDeck();
  }
  function slotAt(i, spec) { const s = SLOTS[i]; let y = s.y; if (s.over != null) { const u = B.items[s.over]; y = SLOTS[s.over].y + (u ? u.spec.h : 0.3); } return { x: s.x, y: y, z: s.z, yaw: 0 }; }
  function stackDeck() { for (let i = 0; i < SLOTS.length; i++) { const it = B.items[i]; if (it) it.under = null; } for (let i = 0; i < SLOTS.length; i++) if (SLOTS[i].over != null && B.items[i] && B.items[SLOTS[i].over]) B.items[SLOTS[i].over].under = B.items[i]; }
  function useDeck(it) { const c = B.car; if (!c || Math.abs(c.v || 0) > 1.2) return null; return { label: it.kind === "pot" ? "Lift" : "Unload", before: function () { it.off = function () { B.items[it.slot] = null; it.slot = null; it.use = null; it.own = "mine"; S.boat.deck = S.boat.deck.filter(function (d) { return B.items[d.i]; }); stackDeck(); keepDeck(); }; return true; } }; }
  function keepDeck() { S.boat.deck = []; for (let i = 0; i < SLOTS.length; i++) if (B.items[i] && !B.items[i].gone) S.boat.deck.push({ k: B.items[i].kind, i: i, q: B.items[i].q || 0 }); }
  function freeSlot() { for (let i = 0; i < SLOTS.length; i++) { if (B.items[i]) continue; const o = SLOTS[i].over; if (o != null && (!B.items[o] || B.items[o].held || B.items[o].spec.h > 0.4)) continue; return i; } return -1; }
  G.spots(function (it, px, pz) {
    const c = B.car; if (!c || !B.dressed || it.kind === "board" || !c.pos || Math.hypot(c.pos.x - px, c.pos.z - pz) > 4.6 || Math.abs(c.v || 0) > 1.2) return null;
    const i = freeSlot(); if (i < 0) return null;
    const s = slotAt(i, it.spec); s.on = hullOf(); s.label = "Load her"; s.reach = 3.2;
    s.done = function (q) { stow(q, i); };
    return [s];
  });
  function stow(it, i) { it.slot = i; it.use = useDeck; it.own = "mine"; B.items[i] = it; stackDeck(); keepDeck(); save("deck"); }
  /* In a boat there is only her deck to put a thing on: what you let go of at
     her wheel, or in the middle of a job at her rail, goes to the first free
     place on it. */
  G.aboard = function (it, sure) {
    const c = B.car, P = CBZ.player; if (!c || !B.dressed || it.kind === "board" || !(sure || P._vehicle === c)) return false;
    const i = freeSlot(), h = hullOf(); if (i < 0 || !h) return false;
    const s = slotAt(i, it.spec); G.rest(it, s.x, s.y, s.z, s.yaw, h); it.fall = 0; stow(it, i); return true;
  };
  // the record follows her
  function track() { const c = B.car, A = arena(); if (!c || !A || !c.pos || c.dead) return; S.boat.x = +c.pos.x.toFixed(2); S.boat.z = +c.pos.z.toFixed(2); S.boat.h = +(c.heading || 0).toFixed(3); if (S.boat.island !== A.id) { S.boat.island = A.id; S.trips++; } }
  function wrecked(c) { return !!((c.dead && !c._scrapped) || c._sinking || (c._stab && (c._stab.capsized || c._stab.flooded))); }
  function emptyDeck() { for (let i = 0; i < SLOTS.length; i++) { if (B.items[i]) G.remove(B.items[i]); B.items[i] = null; } }
  // left out between the islands while you went on without her: nobody tows an empty boat; she lies where the record last had her
  function adrift(c) { emptyDeck(); B.car = null; B.dressed = false; if (CBZ.cityScrapCar && CBZ.cityCars.indexOf(c) >= 0) { try { CBZ.cityScrapCar(c); } catch (e) {} } }
  function broughtIn(c, A) {
    const L = site(A), d = S.boat.deck; adrift(c); S.boat.deck = d; S.boat.x = L.x; S.boat.z = L.wz; S.boat.h = B.yaw; S.boat.island = A.id; S.owed += TOW; if (S.due == null) S.due = days() + 3; knows("amos", "tow", 1); putAfloat(); save("boat brought in");
  }
  function lostHer() {
    // gone down: her goods are gone, and by morning somebody has found her and she is back on the stand
    emptyDeck(); B.sunk = false; B.dressed = false;
    S.boat.st = "hole"; S.boat.boards = 0; S.boat.deck = []; S.boat.island = HOME; S.owed += TIMBER; S.due = null; B.car = null; save("boat lost");
  }
  // the man who is owed for the timber takes her back up until he is paid
  function seize() { emptyDeck(); B.dressed = false; if (B.car && CBZ.cityScrapCar) { try { CBZ.cityScrapCar(B.car); } catch (e) {} } B.car = null; S.boat.st = "held"; S.boat.island = HOME; hoistOnStand(); davitPose(0, 0); save("boat held"); }

  /* ---- NAILING A BOARD ON -------------------------------------------------- */
  const BLOWS = [[-0.57, 3], [0.57, 3]];
  function nailSite(i, out) { const s = B.sites.rows[i], h = hullOf(); h.updateWorldMatrix(true, false); out.p = out.p || new THREE.Vector3(); out.n = out.n || new THREE.Vector3(); out.a = out.a || new THREE.Vector3(); out.p.copy(s.p).applyMatrix4(h.matrixWorld); out.n.copy(s.n).transformDirection(h.matrixWorld); out.a.copy(s.along).transformDirection(h.matrixWorld); return out; }
  const _ns = {};
  G.spots(function (it, px, pz) {
    if (it.kind !== "board" || !B.model || B.nail || S.boat.boards >= BOARDS || B.job) return null;
    const s = nailSite(S.boat.boards, _ns); if (Math.hypot(s.p.x - px, s.p.z - pz) > 2.6) return null;
    return [{ x: s.p.x, y: s.p.y, z: s.p.z, yaw: 0, label: "Nail it on", reach: 2.4, before: function () { nailOn(it); return false; } }];
  });
  function nailOn(it) {
    const i = S.boat.boards, h = B.model, s = B.sites.rows[i], m = G.mesh("board");
    h.updateWorldMatrix(true, false); it.obj.updateWorldMatrix(true, false);
    m.applyMatrix4(_mx.copy(h.matrixWorld).invert().multiply(it.obj.matrixWorld)); h.add(m); G.remove(it);
    const N = B.nail = { i: i, m: m, from: m.position.clone(), fq: m.quaternion.clone(), to: s.p.clone(), tq: s.q.clone().multiply(_q.setFromAxisAngle(_y, s.skew)), t: 0, b: 0, c: 0, ph: 0, H: hammer(), S: nailSite(i, {}) };
    root().add(N.H); N.H.visible = false; N.nails = nailMesh(); N.nails.visible = false; m.add(N.nails);
    const ch = CBZ.playerChar; ch._nail = { at: new THREE.Vector3().copy(N.S.p), n: N.S.n, u: 0.7, m: N.H, rest: new THREE.Vector3(), low: -0.02 - (N.S.p.y < 1.5 ? 0.16 : 0), lean: N.S.p.y < 1.6 ? 0.30 : 0.16 };
    ch.pose = "isleNail"; G.pin = true;
  }
  function root() { const A = arena(); return A ? A.root : CBZ.scene; }
  function nailTick(dt) {
    const N = B.nail; if (!N) return; const ch = CBZ.playerChar, P = CBZ.player, K = ch._nail;
    if (!B.model || !K || P.dead || (P.ko || 0) > 0 || P.driving) { if (N.m.parent) N.m.parent.remove(N.m); endNail(N); return; }
    N.t += dt; ch.pose = "isleNail";
    // the board from your arms to the hull, then an end at a time
    if (N.ph === 0) {
      const u = ease(N.t / 0.55); N.m.position.lerpVectors(N.from, N.to, u); N.m.quaternion.copy(N.fq).slerp(N.tq, u);
      if (N.t >= 0.55) { N.ph = 1; N.t = 0; }
    }
    const side = N.b, x = BLOWS[Math.min(side, BLOWS.length - 1)][0];
    K.at.copy(N.S.p).addScaledVector(N.S.a, x).addScaledVector(N.S.n, 0.03); K.rest.copy(N.S.p).addScaledVector(N.S.a, x * 0.12).addScaledVector(N.S.n, 0.032);
    // you stand to whichever end you are at
    const sx = N.S.p.x + N.S.a.x * x * 0.62 + N.S.n.x * 0.66, sz = N.S.p.z + N.S.a.z * x * 0.62 + N.S.n.z * 0.66, dx = sx - P.pos.x, dz = sz - P.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.02) { const st = Math.min(d, 1.5 * dt); P.pos.x += dx / d * st; P.pos.z += dz / d * st; }
    const want = Math.atan2(-N.S.n.x, -N.S.n.z); ch.group.rotation.y += wrap(want - ch.group.rotation.y) * (1 - Math.exp(-10 * dt));
    if (N.ph === 1) {
      const T = 0.50, u = N.t / T;                      // up and back, a beat, down
      K.u = u < 0.52 ? ease(u / 0.52) : u < 0.64 ? 1 : u < 0.84 ? 1 - Math.pow((u - 0.64) / 0.20, 2) : 0.10 * Math.sin((u - 0.84) / 0.16 * Math.PI);
      if (u >= 0.84 && !N.struck) {
        N.struck = true; N.c++; sfx("metal_hit", { volume: 0.5 }); sfx("thud"); N.nails.visible = true; if (CBZ.shake) CBZ.shake(0.03);
        N.m.position.copy(N.to).addScaledVector(B.sites.rows[N.i].n, 0.010 * (1 - (N.b * 3 + N.c) / 6));
      }
      if (u >= 1) { N.t = 0; N.struck = false; if (N.c >= BLOWS[side][1]) { N.c = 0; N.b++; N.t = -0.35; if (N.b >= BLOWS.length) { B.boards[N.i] = N.m; N.m.position.copy(N.to); S.boat.boards++; endNail(N); save("board"); return; } } }
      if (N.t < 0) K.u = 0.45;
    }
    if (!K.posed) swing(null, K, dt); K.posed = 0;
  }
  function endNail(N) { const ch = CBZ.playerChar; if (N.H.parent) N.H.parent.remove(N.H); if (ch) { ch._nail = null; if (ch.pose === "isleNail") ch.pose = null; } if (M) M.hands(ch); B.nail = null; G.pin = false; }

  // the crank, when Amos is not there to turn it
  if (CBZ.islandFit && CBZ.islandFit.fixtures) CBZ.islandFit.fixtures("isle-davit", {
    prio: 10, look: false,
    list: function (ctx, px, pz) { const D = B.davit; if (!D || !B.model || B.job || S.boat.st === "held" || S.boat.boards < BOARDS || !G.freeHands()) return null; const a = person("amos"); if (a && a.ped && !(a.off > 0)) return null; const s = crankSpot(); return Math.hypot(s.x - px, s.z - pz) < 3 ? [Object.assign(s, { d: 1 })] : null; },
    reach: function () { return 2.2; }, dot: function () { return 0.2; }, name: function () { return "Davit"; },
    verbs: [{ id: "isle-davit-turn", slot: "e", prio: 18, label: "Lower her in", onSelect: function () { G.pin = true; takeCrank(G.me()); } }],
  });
  function myCrank(dt) {
    const J = B.job; if (!J || J.who !== G.me()) return; const P = CBZ.player, s = crankSpot(), ch = CBZ.playerChar;
    if (P.dead || (P.ko || 0) > 0) { leaveCrank(J.who); G.pin = false; return; }
    P.pos.x += (s.x - P.pos.x) * (1 - Math.exp(-6 * dt)); P.pos.z += (s.z - P.pos.z) * (1 - Math.exp(-6 * dt)); ch.group.rotation.y += wrap(s.yaw - ch.group.rotation.y) * (1 - Math.exp(-10 * dt)); ch.pose = "isleCrank";
  }

  /* ---- SOMEBODY ELSE'S BOAT ------------------------------------------------
     The speedboat on the quay is the harbor office's. She can be driven, but
     whoever is on the quay sees whose hands are on her. */
  function othersBoat() {
    const V = CBZ.player && CBZ.player._vehicle; if (!V || !V._islandBoat || V._isleMine || V._isleTaken) return;
    V._isleTaken = true; like("harbor", -3);
    if (CBZ.cityCrime) { try { CBZ.cityCrime(60, { x: V.pos.x, z: V.pos.z, type: "gta" }); } catch (e) {} }
    let best = null, bd = 60; for (const p of FOLK) { if (!p.ped || p.off > 0) continue; const d = dist(p.ped.pos.x, p.ped.pos.z); if (d < bd) { bd = d; best = p; } }
    if (best) say(best, "Hey! That is not your boat!", { act: "stop", ear: 60 });
  }

  /* ---- WHAT YOU WEAR ------------------------------------------------------- */
  function dressMe() {
    if (!CBZ.cityWearOutfit || S.dressed) return; S.dressed = true;
    if (CBZ.cityWardrobeHydrate) CBZ.cityWardrobeHydrate();
    const w = g.cityWornOutfit; if (w && w.id && w.id !== "street") return;        // (somebody who already has clothes of his own keeps them)
    try { CBZ.cityWearOutfit("fisherman", { silent: true }); } catch (e) {}
  }

  /* ---- WHERE YOU START ----------------------------------------------------- */
  function start(A) {
    const L = site(A); if (!L) return null;
    if (A.id === HOME) return { x: L.x + 0.3, y: L.top, z: L.z - 3.5, face: 0 };
    return { x: L.x, y: L.top, z: L.z, face: 0 };
  }

  /* ======================================================================
     THE FRAME
     ====================================================================== */
  const COMING = [], GOING = [];
  let live = null, ageT = 0, sec = 0;
  function enter(A) {
    live = A; ageT = 0;
    standUp(A);
    for (const f of COMING) { try { f(A); } catch (e) { console.error("[isles life]", e); } }
    for (const r of S.loose[A.id] || []) if (G.GOODS[r[0]]) G.item(r[0], { x: r[1], y: r[2], z: r[3], yaw: r[4], own: "mine", q: r[5] || 0 });
    const c = B.car; if (c && CBZ.player._vehicle !== c && Math.hypot(c.pos.x - A.center.x, c.pos.z - A.center.z) > A.radius + 500) adrift(c);
    if (S.boat.st === "sea" && S.boat.island === A.id && !B.car) putAfloat();
  }
  function leave() {
    if (!live) return;
    for (const f of GOING) { try { f(live); } catch (e) { console.error("[isles life]", e); } }
    for (const p of FOLK) if (p.ped) letGone(p); for (const p of FOLK) { p.it = null; p.off = 0; }
    if (B.nail) endNail(B.nail); if (B.job) { leaveCrank(B.job.who); B.job = null; } G.pin = false;
    // the goods on her deck go with her if you are in her
    const ride = B.car && CBZ.player && CBZ.player._vehicle === B.car, keep = ride ? B.items.filter(Boolean) : [];
    for (const it of G.items().slice()) if (keep.indexOf(it) < 0 && !(it.held && it.held.player)) G.remove(it);
    if (!ride) { keepDeckOnly(); B.car = null; B.dressed = false; }
    if (B.cols && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(B.cols); B.cols = null; dropModel();
    if (B.stand && B.stand.parent) { B.stand.parent.remove(B.stand); B.stand.traverse(function (o) { if (o.geometry && !o.geometry._shared) o.geometry.dispose(); }); }
    B.stand = null; B.davit = null; B.rack = null; live = null;
  }
  function keepDeckOnly() { for (let i = 0; i < SLOTS.length; i++) B.items[i] = null; }
  CBZ.onUpdate(46.74, function (dt) {
    // how heavy your arms are, for the legs (systems/handverbs.js loadScale)
    const ld = on() && CBZ.playerChar && CBZ.playerChar._load; CBZ.playerLoad = !on() ? 1 : G.pin ? 0 : ld ? ld.slow : 1;
    const A = arena();
    if (A !== live) { if (live) { keepLoose(); leave(); } if (A && quayOf(A)) enter(A); }
    if (!A || !live || g.state !== "playing") return;
    dt = Math.min(dt || 0, 0.1); ageT += dt;
    nailTick(dt); myCrank(dt); launchTick(dt); othersBoat();
    if (B.davit && B.davit.back > 0 && !B.job) { B.davit.back = Math.max(0, B.davit.back - dt * 0.22); davitPose(ease(B.davit.back), 0); }
    if (B.car && !B.dressed) dressCar();
    tickFolk(A, dt);
    if ((sec -= dt) <= 0) {
      sec = 1;
      const c = B.car;
      if (c) {
        track();
        if (wrecked(c)) B.sunk = true;
        // (taken off the water by the game is not lost: a new start, an island put away. She was seen to go down, or she is where she was)
        if (CBZ.cityCars.indexOf(c) < 0) { emptyDeck(); B.car = null; B.dressed = false; if (B.sunk) lostHer(); }
        // left lying off, and you somewhere else: a harbor sends somebody out for an empty boat, and that is paid for
        else if (!B.sunk && CBZ.player._vehicle !== c && Math.hypot(c.pos.x - A.center.x, c.pos.z - A.center.z) > A.radius + 330 && !near(c.pos.x, c.pos.z, 60) && hidden(c.pos.x, c.pos.y, c.pos.z) && hidden(site(A).x, 0, site(A).wz)) broughtIn(c, A);
        else if (B.sunk) { if (!near(c.pos.x, c.pos.z, 60)) { try { CBZ.cityScrapCar(c); } catch (e) {} lostHer(); } }
        else if (S.owed > 0 && S.due != null && days() > S.due && A.id === HOME && CBZ.player._vehicle !== c && !near(c.pos.x, c.pos.z, 45) && !near(B.x, B.z, 45) && unseen(B.x, 2, B.z)) seize();
      } else if (S.boat.st === "sea" && S.boat.island === A.id) putAfloat();
      if (S.boat.st === "hole" && !B.model && A.id === HOME && unseen(B.x, 2, B.z)) hoistOnStand();
      // boards that walked off are made up again when nobody looks
      if (B.rack && B.model && S.boat.boards < BOARDS && hidden(site(A).stackX, site(A).top, site(A).stackZ)) { let n = 0; for (const it of B.rack) if (!it.gone && it.own === "timber") n++; if (n < BOARDS - S.boat.boards) refill(A); }
    }
  });
  function refill(A) { const L = site(A); for (let i = 0; i < 4; i++) { let has = false; for (const q of B.rack) if (!q.gone && q.own === "timber" && Math.abs(q.z - (L.stackZ - 0.28 + i * 0.185)) < 0.05) has = true; if (!has) B.rack.push(G.item("board", { x: L.stackX, y: L.top + 0.345, z: L.stackZ - 0.28 + i * 0.185, own: "timber", use: useBoard })); } rackTops(); }

  CBZ.islesLife = {
    HOME: HOME, BOARDS: BOARDS, state: function () { return S; }, start: start, dress: dressMe, folk: folk, person: person, persons: function () { return FOLK; }, walk: walk, path: path, home: home, wait: wait, pose: pose, lift: lift, put: put, say: say, order: order,
    mem: mem, like: like, knows: knows, debt: debt, dead: isDead, hour: hour, days: days, near: near, unseen: unseen, pay: pay, earn: earn, save: save, arena: arena, sfx: sfx, hammer: hammer, release: release, letGone: letGone, body: body, show: show, root: root, quay: quayOf, harbour: harbourOf, site: site,
    boat: { get car() { return B.car; }, get model() { return B.model; }, get job() { return B.job; }, nailing: function () { return !!B.nail; }, items: B.items, hull: hullOf, slots: SLOTS, crankSpot: crankSpot, takeCrank: takeCrank, leaveCrank: leaveCrank, keepDeck: keepDeck, stackDeck: stackDeck, raw: B },
    onIsle: function (a, b) { if (a) { COMING.push(a); if (live) a(live); } if (b) GOING.push(b); },
    snapshot: snapshot, restore: restore,
    sig: function () { return [S.boat.st, S.boat.boards, S.boat.deck.length, S.owed, S.pots.length, S.lost ? S.lost.st : ""].join(","); },
  };
})();
