/* ============================================================
   net/netseen.js — WHAT HAPPENS IN THE ROOM HAPPENS FOR EVERYBODY.

   Where people and cars are goes in snapshots (netactors.js, networld.js).
   This is what HAPPENS to them and to the town: it is said once, by the one
   on whose machine it happened, and everybody's own game does the rest with
   the same code that did it there.
     boom   a detonation, with the numbers it was called with. The same charge
            at the same place opens the same wall, breaks the same glass and
            hurts whoever stands there: each his own player and his own street.
            (The host's people die on his word: networld.js "rag" and rows.)
     dent   metal that was hit: where on the car, which way, how hard
     fall   a player who goes down dead: his body falls here as it fell there
     down   one of the host's people who collapses (systems/bodyfall.js), with the
            round that did it: the same fall, the same side, the same sprawl
     plane  one of the light aircraft over the town is brought down. Where they
            are needs no word: all fly by one clock, the host's.
   {t:"ev", e:"boom"|"dent"|"fall"|"plane", ..}
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net || !window.THREE) return;
  const CBZ = window.CBZ, net = CBZ.net, g = CBZ.game;
  const r2 = function (v) { return Math.round((+v || 0) * 100) / 100; };
  const live = function () { return net.active && g.mode === "city" && g.state === "playing"; };
  let hearing = 0;                       // (inside somebody else's word: nothing of it is said again)

  // ---- detonations -------------------------------------------------------------
  const SAID = [], KEEP = ["power", "radius", "scale", "charge", "dirx", "dirz", "mass", "speed", "energy", "frontal", "kind", "airburst", "cause"];
  // the same thing twice (a tank that both machines let go up): within a breath and a few steps it is one
  function known(k, x, y, z) {
    const now = performance.now();
    while (SAID.length && now - SAID[0].t > 900) SAID.shift();
    for (const s of SAID) if (s.k === k && Math.hypot(s.x - x, s.y - y, s.z - z) < 2.5) return true;
    SAID.push({ t: now, k: k, x: x, y: y, z: z }); return false;
  }
  let deep = 0;
  function saysBoom(name, place) {
    const f = CBZ[name]; if (typeof f !== "function" || f._seen) return;
    const w = function () {
      if (deep || hearing || !live() || !net.players.size) { deep++; try { return f.apply(this, arguments); } finally { deep--; } }
      const a = place(arguments), o = a.o || {};
      if (!o.quiet && !o.noDamage) {
        const y = a.y == null ? -999 : a.y;
        if (!known(a.k, a.x, y, a.z)) {
          const q = {}; for (const k of KEEP) if (typeof o[k] === "number" ? isFinite(o[k]) : typeof o[k] === "string" || o[k] === true) q[k] = typeof o[k] === "number" ? Math.round(o[k] * 1000) / 1000 : o[k];
          if (o.vel && o.speed == null) q.speed = r2(Math.hypot(o.vel.x || 0, o.vel.y || 0, o.vel.z || 0));
          net.sendEv({ e: "boom", k: a.k, p: [r2(a.x), a.y == null ? null : r2(a.y), r2(a.z)], o: q });
        }
      }
      deep++; try { return f.apply(this, arguments); } finally { deep--; }
    };
    w._seen = true; CBZ[name] = w;
  }
  net.onEv("boom", function (m) {
    if (!live() || !Array.isArray(m.p)) return;
    const x = +m.p[0], y = m.p[1], z = +m.p[2], o = {}; if (!isFinite(x) || !isFinite(z)) return;
    if (known(m.k, x, y == null ? -999 : y, z)) return;
    for (const k of KEEP) if (m.o && m.o[k] != null) o[k] = m.o[k];
    if (o.power > 60) o.power = 60;
    const R = CBZ.netRemoteActor(m.id); if (R) o.by = R;
    hearing++; try { if (m.k && CBZ.detonate) CBZ.detonate(x, y, z, String(m.k), o); else if (CBZ.cityExplosion) { if (y != null) o.y = y; CBZ.cityExplosion(x, z, o); } } finally { hearing--; }
  });

  // ---- metal ---------------------------------------------------------------------
  // where and which way in the car's own terms: there it stands a little further on
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();
  function whose(car) { return car === CBZ.player._vehicle ? { me: 1 } : net.isHost() && car.nid ? { nid: car.nid } : null; }
  function saysDent() {
    const f = CBZ.cityCarImpact; if (typeof f !== "function" || f._seen) return;
    const w = function (car, pt, dir, energy, o) {
      if (!hearing && live() && net.players.size && car && car.group && pt && dir && energy >= 1.2) {
        const id = whose(car), now = performance.now();
        if (now - (car._dentT || -1e9) > 250) { car._dentT = now; car._dentN = 0; }
        if (id && car._dentN++ < 6) {
          car.group.updateWorldMatrix(true, false); _m.copy(car.group.matrixWorld).invert();
          _p.set(pt.x, pt.y, pt.z).applyMatrix4(_m); _d.set(dir.x || 0, dir.y || 0, dir.z || 0).transformDirection(_m);
          const vel = o && o.vel || { x: car.vx || 0, z: car.vz || 0 }; _v.set(vel.x || 0, 0, vel.z || 0); const s = _v.length(); if (s > 0.01) _v.transformDirection(_m).multiplyScalar(s);
          const word = { p: [r2(_p.x), r2(_p.y), r2(_p.z)], d: [r2(_d.x), r2(_d.y), r2(_d.z)], v: [r2(_v.x), r2(_v.z)], f: r2(energy), r: o && o.r ? r2(o.r) : 0 };
          // a crash folds the end it hit (city/crashphys.js foldOf: in the car's own terms already)
          if (o && o.depth != null) word.k = r2(o.depth);
          if (o && o.fold) { const F = o.fold; word.o = [r2(F.p.x), r2(F.p.z), r2(F.n.x), r2(F.n.z), r2(F.half), r2(F.depth), F.side ? 1 : 0, r2(F.reach)]; }
          // what it has broken so far (crashphys.js breakParts): lamps, wheels, the bonnet, the glass
          if (car._parts) word.q = { p: car._parts, h: car.engineHp == null ? 100 : Math.round(car.engineHp), f: car._flats | 0 };
          if (id.nid && energy > 4) { const L = car._dents || (car._dents = []); L.push(word); if (L.length > 8) L.shift(); }      // (for whoever sees this car later)
          net.sendEv(Object.assign({ e: "dent" }, id, word));
        }
      }
      return f.apply(this, arguments);
    };
    w._seen = true; CBZ.cityCarImpact = w;
  }
  net.onEv("dent", function (m) {
    if (!live() || !Array.isArray(m.p) || !Array.isArray(m.d) || !CBZ.cityCarImpact) return;
    const R = m.me ? CBZ.netRemoteActor(m.id) : null, C = m.me ? null : CBZ.netPuppetCar(m.nid), group = R ? R.carVis : C && C.group;
    if (!group) return;
    dent(m, group, R || C, C, false);
  });
  net.dentsOf = function (C, list) { for (const m of list || []) if (Array.isArray(m.p) && Array.isArray(m.d) && Array.isArray(m.v) && CBZ.cityCarImpact) dent(m, C.group, C, C, true); };
  function dent(m, group, own, C, old) {
    const car = C && C.car || (own._body && own._body.group === group ? own._body : (own._body = { group: group, v: 0, vx: 0, vz: 0 }));
    if (m.q && m.q.p && CBZ.crashPhys) { car._parts = Object.assign(CBZ.crashPhys.newParts(), m.q.p); car.engineHp = m.q.h; car._flats = m.q.f | 0; car.dims = car.dims || group.userData.vehicleDims; }
    group.updateWorldMatrix(true, false); _m.copy(group.matrixWorld);
    _p.fromArray(m.p).applyMatrix4(_m); _d.fromArray(m.d).transformDirection(_m); _v.set(+m.v[0] || 0, 0, +m.v[1] || 0); const s = _v.length(); if (s > 0.01) _v.transformDirection(_m).multiplyScalar(s);
    hearing++;
    try {
      CBZ.cityCarImpact(car, { x: _p.x, y: _p.y, z: _p.z }, { x: _d.x, y: _d.y, z: _d.z }, Math.min(40, +m.f || 0), { r: m.r || undefined, vel: { x: _v.x, z: _v.z }, depth: m.k,
        fold: Array.isArray(m.o) ? { p: { x: +m.o[0], y: 0, z: +m.o[1] }, n: { x: +m.o[2], y: 0, z: +m.o[3] }, half: +m.o[4], depth: +m.o[5], side: !!m.o[6], reach: +m.o[7] } : undefined });
      if (m.q && CBZ.carDents && CBZ.carDents.show) CBZ.carDents.show(car);
      if (old) return;
      if (m.f > 3 && CBZ.sfx) CBZ.sfx("crash", { dist: Math.hypot(_p.x - CBZ.player.pos.x, _p.z - CBZ.player.pos.z), volume: Math.min(1, m.f / 14) });
    } finally { hearing--; }
  }

  // the glass, the lamps and the dirt of two cars that met (city/crashburst.js)
  const paint = function (c) { return c ? net.carPaint(c) : undefined; };
  function saysBurst() {
    const B = CBZ.crashBurst, f = B && B.hit; if (!f || f._seen) return;
    B.hit = function (o) {
      if (!hearing && live() && net.players.size && o && o.ebs > 1 && (net.isHost() || o.a === CBZ.player._vehicle || o.b === CBZ.player._vehicle)) {
        const q = { a: paint(o.a), b: paint(o.b) }; for (const k in o) if (typeof o[k] === "number" && isFinite(o[k])) q[k] = r2(o[k]);
        for (const k of ["va", "vb"]) if (o[k]) q[k] = [r2(o[k].x), r2(o[k].z)];
        net.sendEv({ e: "burst", o: q });
      }
      return f.apply(this, arguments);
    };
    B.hit._seen = true;
  }
  net.onEv("burst", function (m) {
    const q = m.o; if (!live() || !q || !CBZ.crashBurst || !isFinite(q.x) || !isFinite(q.z) || Math.hypot(q.x - CBZ.player.pos.x, q.z - CBZ.player.pos.z) > 160) return;
    const o = Object.assign({}, q); for (const k of ["a", "b"]) o[k] = q[k] != null ? { color: q[k] } : null; for (const k of ["va", "vb"]) o[k] = Array.isArray(q[k]) ? { x: +q[k][0], z: +q[k][1] } : null;
    hearing++; try { CBZ.crashBurst.hit(o); } finally { hearing--; }
  });

  // ---- a player goes down -----------------------------------------------------------
  CBZ.netFell = function (p, d, imp) {     // (city/ragdoll.js: my own body has begun to fall)
    if (!live() || !net.players.size) return;
    net.sendEv({ e: "fall", p: p ? [r2(p.x), r2(p.y), r2(p.z)] : 0, d: d ? [r2(d.x), r2(d.y), r2(d.z)] : 0, f: r2(imp) });
  };
  net.onEv("fall", function (m) { const R = CBZ.netRemoteActor(m.id); if (R) R.fell = { p: m.p || null, d: m.d || null, f: Math.min(30, +m.f || 6), t: performance.now() }; });

  // ---- the host's people go down --------------------------------------------------------
  const FALL = ["dirX", "dirZ", "force", "vx", "vz", "dead", "ko", "hold", "dur", "landed", "fromX", "fromZ", "zone", "cal", "wkey", "dist", "cause", "variant", "side", "style", "alreadyLying"];
  function saysDown() {
    const F = CBZ.bodyFall, f = F && F.start; if (!f || f._seen) return;
    F.start = function (a, o) {
      if (!hearing && live() && net.isHost() && net.players.size && a && a.nid && (a.dead || a.ko > 0 || o && o.dead)) {
        const q = {}; for (const k of FALL) { const v = o && o[k], t = typeof v; if (t === "number" ? isFinite(v) : t === "string" || v === true) q[k] = t === "number" ? r2(v) : v; }
        const gr = a.group, p = gr ? gr.position : a.pos, r = f.apply(this, arguments);
        if (r) net.sendEv({ e: "down", nid: a.nid, o: q, sd: a._deathSeed, h: gr ? r2(gr.rotation.y) : 0, p: [r2(p.x), r2(p.y), r2(p.z)] });
        return r;
      }
      return f.apply(this, arguments);
    };
    F.start._seen = true;
  }
  net.onEv("down", function (m) {
    const P = live() && net.guest() && CBZ.netPuppetByNid(m.nid); if (!P || P.netRag || !CBZ.bodyFall) return;
    if (Array.isArray(m.p)) P.group.position.set(+m.p[0], +m.p[1], +m.p[2]);
    P.group.rotation.y = +m.h || 0; if (m.sd != null) P._deathSeed = m.sd;
    if (m.o && m.o.dead) P.dead = true;
    P.lies = !!CBZ.bodyFall.start(P, m.o || {});
  });

  // ---- the light aircraft over the town ------------------------------------------------
  const sky = function () { return CBZ.airTrafficNet; };
  net.onEv("plane", function (m) { if (live() && sky()) { hearing++; try { sky().down(m.no, m.o || {}); } finally { hearing--; } } });
  net.on("world", function (m) {
    if (!net.guest()) return;
    if (m.sky != null && sky()) sky().clock(m.sky);
    if (m.day != null && CBZ.dayPhase) { const a = CBZ.dayPhase(), d = ((m.day - a) % 1 + 1.5) % 1 - 0.5; if (Math.abs(d) > 0.0015) CBZ.dayPhase(Math.abs(d) > 0.02 ? m.day : a + d * 0.2); }      // (the same sun: put right at once, or a little at a time)
  });
  net.sky = function () { return { sky: sky() ? r2(sky().clock()) : undefined, day: CBZ.dayPhase ? Math.round(CBZ.dayPhase() * 1e5) / 1e5 : undefined }; };

  /* HUNG IN AT THE JOIN, outside everything else that has hung itself into the same calls
     (a dozen files wrap the explosion after the page has loaded). */
  net.on("welcome", function () {
    saysBoom("detonate", function (a) { return { x: +a[0], y: a[1], z: +a[2], k: a[3] || "", o: a[4] }; });
    saysBoom("cityExplosion", function (a) { return { x: +a[0], y: a[2] && a[2].y, z: +a[1], k: "", o: a[2] }; });
    saysDent(); saysBurst(); saysDown();
    if (sky()) sky().onDown = function (no, o) { if (!hearing && live() && net.players.size) net.sendEv({ e: "plane", no: no, o: o }); };
  });
})();
