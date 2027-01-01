/* ============================================================
   net/netcars.js — ONE CAR, WHOEVER LOOKS AT IT.

   A car belongs to him who drives it; all the others are the host's. He who
   fires finds out on his own machine what his round met (systems/fpsmode.js
   sees every car of the room: CBZ.netCars), shows it at once, and says it:
     carhit   metal, a pane or somebody in a seat, in the car's own terms.
              Everybody sees the hole; the car's owner takes the damage.
     wear     what has become of it, from its owner, when that changes: the
              motor, the tyres, the lamps, the glass, smoke, fire, a burnt-out
              wreck. (Dents travel as they are made: netseen.js "dent".)
   A car that changes hands takes its wear along: net.carWear, net.carWorn.
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net || !window.THREE) return;
  const C = window.CBZ, net = C.net, g = C.game, T = window.THREE;
  const inTown = function () { return net.active && g.mode === "city"; };
  const r2 = function (v) { return Math.round((+v || 0) * 100) / 100; }, a3 = function (v) { return [r2(v.x), r2(v.y), r2(v.z)]; };
  const three = function (a) { return Array.isArray(a) && a.length === 3 && a.every(Number.isFinite); };
  const driven = function () { const P = C.player; return P && P.driving && P._vehicle || null; };
  let quiet = 0;

  // ---- which car ------------------------------------------------------------------
  // somebody else's: { c: his id } or { n: its number in the host's street }; null: it is for me to say
  function others(car) { return !car ? null : car._netCar || (net.guest() && car._netNid ? { n: car._netNid } : null); }
  function nameOf(car) { return others(car) || (car === driven() ? { c: net.id } : net.isHost() && car.nid ? { n: car.nid } : null); }
  function find(q) {
    if (q.c != null) { if (q.c === net.id) return driven(); const R = C.netRemoteActor(q.c); return R && R.driving && !R.fly && R._carProxy || null; }
    if (!Number.isSafeInteger(q.n)) return null;
    if (net.isHost()) { for (const c of C.cityCars || []) if (c.nid === q.n) return c === driven() ? null : c; return null; }
    const p = C.netPuppetCar(q.n); return p && (p.car || p) || null;
  }
  const forMe = function (q) { return q.c === net.id || q.c == null && net.isHost(); };
  // every car of the room that is not in my own street's list
  const cars = [], remotes = []; let carsAt = -1;
  C.netCars = function () {
    if (carsAt === C.now && carsAt !== undefined) return cars;
    carsAt = C.now; cars.length = remotes.length = 0; if (!inTown()) return cars;
    for (const R of C.netRemoteList(remotes)) if (R.driving && !R.fly && !R.loading && R.carVis && R._carProxy) cars.push(R._carProxy);
    if (net.guest() && C.netPuppetCars) C.netPuppetCars(cars);
    return cars;
  };

  /* WHAT HAS NO CABIN COVERS NOBODY BUT WHERE IT IS. A motorcycle, a boat: a box round it swallowed the
     round meant for him who sits on it. There the metal itself is asked. undefined: it has a cabin;
     null: the round goes by it. */
  const ray = new T.Raycaster(), metal = [];
  C.carOpenRay = function (car, o, d, from, far) {
    const G = car.group; if (!G || car._deferred || car._proxy || !/motorcycle|boat/.test(G.userData.carStyle || "")) return undefined;
    metal.length = 0;
    (function walk(q) {
      const u = q.userData || {}; if (q.name === "moto_rider" || q.name === "people" || u._pedOwned || u.occupant || u.humanScale || u.goreDecal || q.isSprite || q !== G && !q.visible) return;
      if (q.isMesh) metal.push(q); for (const k of q.children) walk(k);
    })(G);
    if (!metal.length) return undefined;                    // (drawn by somebody else far off: the box will do)
    G.updateWorldMatrix(true, true); ray.ray.origin.copy(o); ray.ray.direction.copy(d); ray.near = Math.max(0, from - 0.05); ray.far = far;
    const L = ray.intersectObjects(metal, false); return L.length ? L[0].distance : null;
  };

  // ---- a round has met it -----------------------------------------------------------
  const M = new T.Matrix4(), p = new T.Vector3(), n = new T.Vector3(), d = new T.Vector3();
  let said = [];
  function say(car, q, at, face, way) {
    const who = nameOf(car); if (!who || !car.group || !net.players.size || said.length >= 60) return;
    car.group.updateWorldMatrix(true, false); M.copy(car.group.matrixWorld).invert();
    if (at) q.p = a3(p.copy(at).applyMatrix4(M)); if (face) q.q = a3(n.copy(face).transformDirection(M)); if (way) q.d = a3(d.copy(way).transformDirection(M));
    said.push(Object.assign(q, who));
  }
  C.onAlways(60.41, function () { if (said.length) { const L = said; said = []; if (inTown()) net.sendEv({ e: "carhit", l: L }); } });
  // vehicles.js cityDamageCar asks first. true: it is another's car, and he has been told
  C.netCarStruck = function (car, amount, o) {
    if (!inTown()) return false; const far = !!others(car); o = o || {};
    // (a blast is heard by everybody, and each hurts his own cars with it; a rocket that went INTO this one is for its owner)
    if (!quiet && !net.isHearing() && o.byPlayer && (o.direct || !o.blast && (o.point || far)))
      say(car, { k: "p", w: r2(amount), z: r2(o.cal || 1), b: o.crumple ? 1 : 0, x: o.direct ? 1 : 0 }, o.point, o.normal, o.dir);
    return far;
  };
  C.netCarNotMine = function (car) { return inTown() && !!others(car); };
  // somebody in a seat of the host's car, who has no body of his own on this page
  C.netSeatStruck = function (seat, w, hit) {
    if (!inTown() || !net.guest() || !others(seat.car)) return false;
    const fall = C.weaponFalloffMul ? C.weaponFalloffMul(w, hit.dist) : 1;
    say(seat.car, { k: "s", s: seat.seat.slot, h: seat.head ? 1 : 0, w: Math.max(1, Math.round(w.damage * (seat.head ? w.headMult : 1) * fall)), g: w.key, l: w.nonlethal ? 1 : 0 });
    return true;
  };
  function wrapGlass() {
    const G = C.carGlass, f = G && G.hit; if (!f || f._net) return;
    G.hit = function (car, o) {
      const r = f.apply(this, arguments);
      if (r && !r.alreadyBroken && !quiet && inTown() && !net.isHearing() && o && o.point && (o.directPlayer || o.melee))
        say(car, { k: "g", g: r.pane, z: r2(o.cal || 1), b: o.pellets ? 1 : 0, m: o.melee ? o.heavy ? 2 : 1 : 0 }, o.point, o.normal, o.dir);
      return r;
    };
    G.hit._net = true;
  }
  net.onEv("carhit", function (m) {
    if (!inTown() || m.id === net.id || !net.players.has(m.id) || !Array.isArray(m.l)) return;
    for (const q of m.l.slice(0, 60)) { if (!q) continue; quiet++; try { struck(q, m.id); } catch (e) { console.error("[net] carhit", e); } finally { quiet--; } }
  });
  function struck(q, by) {
    const car = find(q), me = forMe(q); if (!car || !car.group || car._deferred && !me) return;
    const R = C.netRemoteActor(by), amount = Math.max(0, Math.min(400, +q.w || 0)), cal = Math.max(0.3, Math.min(4, +q.z || 1));
    if (q.k === "s") {
      if (!me || q.n == null) return; if (car._deferred && C.cityWakeCar) C.cityWakeCar(car);
      const st = car.occ && car.occ.seats.find(function (s) { return s.slot === q.s; }), a = st && C.carSeatTake(car, st);
      if (a && net.struck) net.struck(a, { id: by, k: a.kind === "cop" ? "cop" : "ped", dmg: amount, head: q.h, nl: q.l, gun: q.g });
      return;
    }
    if (me && car._deferred && C.cityWakeCar) C.cityWakeCar(car);
    const G = car.group; G.updateWorldMatrix(true, false); const E = G.matrixWorld;
    const at = three(q.p) ? new T.Vector3(...q.p).applyMatrix4(E) : null, face = three(q.q) ? new T.Vector3(...q.q).transformDirection(E) : new T.Vector3(0, 1, 0), way = three(q.d) ? new T.Vector3(...q.d).transformDirection(E) : face.clone().negate();
    const eye = C.camera ? C.camera.position : C.player.pos, dist = at ? at.distanceTo(eye) : 1e9;
    if (q.k === "g") { if (at && C.carGlass) C.carGlass.hit(car, { pane: String(q.g), point: at, normal: face, dir: way, cal, pellets: !!q.b, melee: !!q.m, heavy: q.m === 2, dist }); return; }
    if (at && dist < 90 && !q.x) {
      if (C.bulletImpact) C.bulletImpact(at, face, { kind: "spark", power: cal });
      if (C.bulletHole && !car._proxy) C.bulletHole(at, face, { size: 0.12 + cal * 0.1, parent: G, dist, car: true, dir: way });
      if (car === driven() && C.sfx) C.sfx("hit", { dist: 1, volume: 0.6, pitch: 0.8 });
    }
    if (!me || !(amount > 0)) return;
    if (q.x && at && C.cityCarImpact) C.cityCarImpact(car, at, { x: way.x, y: Math.min(-0.1, way.y), z: way.z }, 32, { r: 1.5 });
    C.cityDamageCar(car, amount, { byPlayer: false, attacker: R, crumple: !!q.b, point: at || undefined, normal: face, dir: three(q.d) ? way : undefined, cal, blast: !!q.x, direct: !!q.x, cause: q.x ? "explosion" : undefined });
    if (R && net.isHost() && q.n != null && (car._patrolCar || car._cruiser || car._fleetId) && C.now > (R._unitHitT || 0)) { R._unitHitT = C.now + 1500; if (C.netOffense) C.netOffense(R, 60, "assault-officer", R.pos.x, R.pos.z, true); }
  }

  // ---- what has become of it ----------------------------------------------------------
  // null: nothing is wrong with it
  function wearOf(car) {
    const hp = car.engineHp == null ? 100 : Math.max(0, Math.ceil(car.engineHp)), w = {}, P = car._parts, S = C.carGlass && C.carGlass.stateOf(car) ? C.carGlass.state(car) : null;
    if (hp < 100) w.h = hp; if (car._flats) w.f = car._flats; if (P && P.lamps) w.l = P.lamps; if (S) w.g = S; if (car.bulletproof) w.a = 1;
    if (car._exploded || car._husk) w.x = 1; else if (car._onFire) w.b = 1; else if (car._smoking) w.s = 1;
    for (const k in w) return w; return null;
  }
  const HIS = new Map(), ITS = new Map(), smoking = new Set(); let turn = 0, mySaid = "null", since = 0;
  function forget() { HIS.clear(); ITS.clear(); smoking.clear(); mySaid = "null"; turn++; }
  for (const w of ["welcome", "_offline", "_clearPuppets"]) net.on(w, forget);
  for (const w of ["join", "host"]) net.on(w, function () { mySaid = "null"; if (!net.hasFeat("to")) turn++; });      // (said again, for him who has just come)
  net.on("leave", function (m) { HIS.delete(m.id); });
  function put(map, k, w) { w = w && typeof w === "object" ? w : {}; map.set(k, { w, key: JSON.stringify(w) }); }
  // (a car of the host's comes with its wear and goes with it, networld.js "meta"; in between every change is told to those who have it)
  net.wearNow = function (car) { return others(car) ? null : wearOf(car); };
  net.carWorse = function (nid, w, gone) { if (gone || !w && !ITS.has(nid)) ITS.delete(nid); else put(ITS, nid, w); };
  net.onEv("wear", function (m) {
    if (!inTown() || !net.players.has(m.id)) return;
    if (m.c) put(HIS, m.id, m.w); else if (m.id === net.hostId && Array.isArray(m.l)) for (const q of m.l) if (Array.isArray(q) && Number.isSafeInteger(q[0]) && (!net.carLook || net.carLook(q[0]))) put(ITS, q[0], q[1]);
  });
  C.onAlways(46.41, function (dt) {
    if (!inTown() || g.state !== "playing" && g.state !== "paused") return; wrapGlass();
    for (const car of smoking) { if (!(car._onFire || car._smoking) || !car.group || !car.group.parent) smoking.delete(car); else if (!car._netNid) C.cityCarSmoulder(car, dt); }
    if ((since += dt || 0.016) < 0.25) return; since = 0;
    if (net.players.size) {
      const c = driven();
      if (c && !others(c)) { const w = wearOf(c), k = JSON.stringify(w); if (k !== mySaid) { mySaid = k; net.sendEv({ e: "wear", c: 1, w }); } }
      if (net.isHost()) {
        const L = [];
        for (const q of C.cityCars || []) {
          if (!q.nid || q === c || q.engineHp == null && !q._flats && !q._parts && !q.dead && !q._smoking && !q.bulletproof && !(C.carGlass && C.carGlass.stateOf(q))) continue;
          const w = wearOf(q), k = turn + JSON.stringify(w); if (q._wearSaid === k || !w && q._wearSaid === undefined) continue; q._wearSaid = k; L.push([q.nid, w]);
        }
        if (!net.hasFeat("to")) for (let i = 0; i < L.length; i += 40) net.sendEv({ e: "wear", l: L.slice(i, i + 40) });
        else if (L.length) for (const id of net.players.keys()) { const l = L.filter(function (q) { return net.sees(id, q[0]); }); for (let i = 0; i < l.length; i += 40) net.sendEv({ e: "wear", to: id, l: l.slice(i, i + 40) }); }
      }
    }
    HIS.forEach(function (q, id) { const R = C.netRemoteActor(id); if (R && R.driving && !R.fly && R._carProxy) lay(R._carProxy, q); });
    if (net.guest()) ITS.forEach(function (q, nid) { const u = C.netPuppetCar(nid), car = u && (u.car || u); if (car && !car._deferred && car !== driven()) lay(car, q); });
  });
  function lay(car, q) {
    const again = car._wornBuilds !== undefined && car._wornBuilds !== (car._builds | 0); if (car._wornKey === q.key && !again) return;
    const w = q.w; car._wornKey = q.key; car._wornBuilds = car._builds | 0; if (q.key !== "{}") car._kept = true; else if (car._kept === undefined) return; quiet++;
    try {
      if (car._proxy && C.cityWakeCar) C.cityWakeCar(car);
      car.engineHp = w.h == null ? 100 : w.h; car.bulletproof = !!w.a;
      if ((w.f | 0) !== (car._flats | 0)) { car._flats = w.f | 0; if (w.f) C.cityTyresShow(car); else C.cityTyresMend(car); }
      if (w.l && C.crashPhys) { const P = car._parts || (car._parts = C.crashPhys.newParts()); if (P.lamps !== w.l) { P.lamps = w.l; C.carDents.show(car); } }
      if (!w.g && !w.x && C.carGlass && C.carGlass.state(car)) C.carGlass.resetCar(car);
      if (w.g && !w.x && C.carGlass) {
        const e = C.camera && C.camera.position, near = e && car.pos.distanceTo(e) < 45, was = C.carGlass.state(car) || {};
        if (near) for (const k in w.g) if (w.g[k] === 2 && was[k] !== 2) C.carGlass.hit(car, { pane: k, forceShatter: true });
        C.carGlass.put(car, w.g);
      }
      car._onFire = !!w.b; car._smoking = !!(w.b || w.s); if (w.b) { car._fuse = 4; car._fuseOnly = true; } if (car._smoking) smoking.add(car);
      if (w.x && (!car.dead || again)) { car.dead = car._exploded = car._husk = true; car._flats = 15; C.cityTyresShow(car); C.cityCarBurnOut(car); }
    } catch (e) { console.error("[net] wear", e); } finally { quiet--; }
  }

  // ---- it changes hands -----------------------------------------------------------------
  net.carWear = function (car) {
    const o = { k: C.carWreck ? C.carWreck.pack(car) : null }; if (car._exploded) o.x = 1; else if (car._onFire) o.b = r2(car._fuse); if (car.bulletproof) o.a = 1;
    return o.k || o.x || o.b || o.a ? o : undefined;
  };
  net.carWorn = function (car, o) {
    if (!car || !o || typeof o !== "object") return;
    try {
      if (o.k && C.carWreck) C.carWreck.put(car, o.k); if (o.a) car.bulletproof = true;
      if (o.x) C.cityCarHusk(car); else if (o.b) C.cityCarIgnite(car, false, { fuse: Math.max(0.5, Math.min(20, +o.b || 3)), fuseOnly: true });
    } catch (e) { console.error("[net] carWorn", e); }
  };
  // (he went with his line: what was last said of the car he drove)
  net.lastWear = function (car, id) { const q = HIS.get(id); if (!q || !car) return; if (q.w.x) C.cityCarHusk(car); else lay(car, q); };
})();
