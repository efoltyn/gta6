/* The boats of Cape Harbor and Lantern Key.

   The piers stood there with four painted hulls on them that nobody could step into. Real boats lie at them now, records
   like every car's: they rock (world/water_buoyancy.js), are seen from afar (city/far_boats.js), can be boarded and taken,
   and taking one is theft. At the foot of the first pier stands the harbour hut, and in it the broker of city/boatyard.js:
   buy, finance, sell; and for a day, rent. A pump on the pier fills a tank. Two of each harbour's boats go out by day,
   round the bay and home, stern first into their place, their gulls behind them. People sit on some of the others.

     F.marinaSlots(P)      where hulls can lie at a port's piers: {x, z, heading, loa, beam, end}
     F.marinaDesk()        the hut's counter nearest to him (city/marina.js hands it to the broker)
     F.marinaStand(A)      builds the huts, the boards, the pumps (world.js)
     F.marinaAudit()
   The ferries and the freighters are not here.                                                                          */
(function (C) {
  "use strict";
  const F = C && C.frontier;
  if (!F) return;
  const g = C.game || {}, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, H = (a, b, s) => C.hash01 ? C.hash01(a, b, s) : .5;
  const ports = () => (F.havens ? F.havens() : []).filter(P => P.piers.length);
  // what lies there: model, length, beam. Bigger ones towards the end of a pier
  const HULLS = [["Reefline 40 Dive", 12, 4], ["Bellamar Corsa 46", 15, 4.2], ["Baymaster 25", 7.5, 2.6], ["Speedboat", 6.2, 2.1], ["Baymaster 25", 7.5, 2.6], ["Calanque Tender 15", 4.5, 2], ["Speedboat", 6.2, 2.1], ["Vareo GT", 3.3, 1.2]];
  const RENT = ["Speedboat", 180];

  // two boxes on the water, each {x, z, heading, l, b}: do they touch
  function hit(a, b) {
    for (const [p, q] of [[a, b], [b, a]]) for (const s of [0, 1]) {
      const h = p.heading + s * Math.PI / 2, ux = sin(h), uz = cos(h), d = Math.abs((q.x - p.x) * ux + (q.z - p.z) * uz), e = q.heading - h;
      if (d > (s ? p.b : p.l) / 2 + Math.abs(cos(e)) * q.l / 2 + Math.abs(sin(e)) * q.b / 2) return false;
    }
    return true;
  }
  F.marinaSlots = P => {
    if (P.slots) return P.slots;
    const D = (F.layoutOf(P.town) || {}).def || {}, X = F.places[P.town][1], Z = F.places[P.town][2], out = [], taken = [];
    for (const q of D.boats || []) taken.push({ x: X + q[1], z: Z + q[2], heading: q[3], l: q[0] === "trawler" ? 14 : 5, b: q[0] === "trawler" ? 5.2 : 2 });
    // The launches placed by dress.js arrive after the broker's fleet. Reserve
    // their water now, including clearance for fenders at either end.
    for (const [x, z, heading] of D.moor || []) taken.push({ x: X + x, z: Z + z, heading, l: 7.2, b: 2.5 });
    // (his own berths, frontier/harbour.js: nobody lies there)
    for (const q of F.berths ? F.berths() : []) taken.push({ x: q.x, z: q.z, heading: q.heading, l: q.loa + 1, b: q.beam });
    for (const q of P.piers) taken.push({ x: q.x + q.dx * q.len / 2, z: q.z + q.dz * q.len / 2, heading: Math.atan2(q.dx, q.dz), l: q.len, b: q.w });
    const deep = (x, z, h, l, b) => [-.5, 0, .5].every(t => F.coast(x + sin(h) * l * t, z + cos(h) * l * t) < -(b / 2 + 1.5));
    let k = 0;
    for (const q of P.piers.filter(q => q.w < 20)) for (const s of [1, -1]) {
      let t = q.len - 3.5, misses = 0;
      while (t > q.len * .22 && out.length < 9 && misses < 60) {
        const [model, l, b] = HULLS[k % HULLS.length], o = q.w / 2 + b / 2 + .55, m = t - l / 2, h = Math.atan2(q.dx, q.dz);
        const x = q.x + q.dx * m + q.dz * s * o, z = q.z + q.dz * m - q.dx * s * o, box = { x, z, heading: h, l: l + 1, b: b + .4 };
        // (a foot of water between hull and planks: the pier itself is one of those it may not touch, less its rub rail)
        if (m - l / 2 < 3 || !deep(x, z, h, l, b) || taken.some(w => hit(w, box))) { t -= 1.5; misses++; continue; }
        taken.push(box); out.push({ x, z, heading: h, loa: l, beam: b, model, pier: q, side: s, end: q.len - m }); k++; t -= l + 1.6;
      }
    }
    return P.slots = out;
  };

  // ---- the hut, the board, the pump ---------------------------------------------------------------------------------
  // at the foot of the first pier, off the street, on dry ground, nothing standing there
  function foot(P) {
    if (P.hut !== undefined) return P.hut;
    const lay = F.layoutOf(P.town) || {}, lots = (lay.lots || []).concat(lay.dead || []);
    for (const q of P.piers) for (let r = 5; r < 34; r += 1.5) for (const s of [5, -5, 8, -8, 11, -11, 15, -15, 20, -20]) {
      const x = q.x - q.dx * r + q.dz * s, z = q.z - q.dz * r - q.dx * s;
      if (F.coast(x, z) < 5 || F.height(x, z) > 2 || [[3, 3], [3, -3], [-3, 3], [-3, -3]].some(([a, b]) => F.coast(x + a, z + b) < 2.6 || Math.abs(F.height(x + a, z + b) - F.height(x, z)) > .25)) continue;
      if (lots.some(l => Math.abs(x - l.cx) < l.w / 2 + 4 && Math.abs(z - l.cz) < l.d / 2 + 4)) continue;
      if ((lay.lanes || []).some(l => { for (let i = 0; i + 1 < l.pts.length; i++) { const [a, b] = l.pts[i], [c, d] = l.pts[i + 1], L = (c - a) ** 2 + (d - b) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / L)); if (hyp(x - a - (c - a) * t, z - b - (d - b) * t) < l.half + 4) return true; } return false; })) continue;
      return P.hut = { x, z, y: F.height(x, z), pier: q };
    }
    return P.hut = null;
  }
  F.marinaStand = A => {
    const O = C.outskirts; if (!O || !O.Frame || !F.finishPaint || !F.hut) return;
    const L = O.mats();
    for (const P of ports()) {
      const h = foot(P); if (!h) continue;
      const K = new O.Frame(A.root, h.x, h.y, h.z, 0), q = h.pier, bx = q.x + q.dx * q.len * .5 - h.x + q.dz * (q.w / 2 - .45), bz = q.z + q.dz * q.len * .5 - h.z - q.dx * (q.w / 2 - .45), top = .4 - h.y;
      // the hut looks along the pier: its door and its counter towards the water
      const face = q.dx > 0 ? "x+" : q.dx < 0 ? "x-" : q.dz > 0 ? "z+" : "z-", X = face[0] === "x";
      F.hut(K, { x: 0, z: 0, w: X ? 3 : 4, d: X ? 4 : 3, h: 2.6, face, at: -.9, dw: 1, dh: 2.1, wall: "blue", leaf: "plank", iron: "dark", floor: "plank", inside: "bare",windows:[["front",.75,1.4,1.07,2.1]]});
      K.box("white", 0, 2.7, 0, X ? 3.7 : 4.7, .2, X ? 4.7 : 3.7);
      P.desk = { x: h.x + q.dx * 2.9 + q.dz * .9, z: h.z + q.dz * 2.9 - q.dx * .9 };
      // the pump: a cabinet, a hose, a drum beside it
      K.box("red", bx, top + .62, bz, .5, 1.24, .42); K.box("white", bx, top + 1.3, bz, .54, .14, .46); K.box("dark", bx, top + 1.0, bz, .52, .3, .44); K.cyl("dark", bx, top + .5, bz + .3, .18, .18, .08, 12, Math.PI / 2);
      K.solid(bx - .28, bx + .28, bz - .25, bz + .25, top, top + 1.4);
      P.pump = { x: h.x + bx, z: h.z + bz };
      F.finishPaint(K, { blue: L.paint(0x2f5a78), white: L.paint(0xe2ded2), red: L.paint(0xa8332a), dark: L.paint(0x24272a), plank: L.paint(0x7f6c52) }, { lamp: false });
      // (beside the hut, not before it, on the side where no house stands within twelve metres of the words; or not at all)
      const lay = F.layoutOf(P.town), walls = lay ? lay.lots.concat(lay.dead || []) : [];
      const s = [1, -1].find(s => { for (let a = 0; a <= 12; a += 2) for (const b of [-1.6, 0, 1.6]) { const x = h.x + s * q.dz * 5.4 - q.dx * a + q.dz * b, z = h.z - s * q.dx * 5.4 - q.dz * a - q.dx * b; if (walls.some(l => Math.abs(x - l.cx) < l.w / 2 + .4 && Math.abs(z - l.cz) < l.d / 2 + .4) || (!a && F.coast(x, z) < 1)) return false; } return true; });
      if (F.sign && s) F.sign(A, h.x + s * q.dz * 5.4, h.z - s * q.dx * 5.4, Math.atan2(-q.dx, -q.dz), () => "BOATS", () => (F.towns[P.town] && F.towns[P.town].name || P.name) + " harbour", 2.6);
    }
  };
  F.marinaDesk = () => {
    const p = C.player && C.player.pos; let b = null, bd = 1e18;
    for (const P of ports()) if (P.desk) { const d = p ? hyp(P.desk.x - p.x, P.desk.z - p.z) : 0; if (d < bd) { bd = d; b = P.desk; } }
    return b;
  };

  // ---- the boats ----------------------------------------------------------------------------------------------------
  const FLEET = []; let bound = false;                                      // {car, S, P, trip, posts}
  function fill() {
    FLEET.length = 0;
    const E = C.cityEcon; if (!C.cityMakeCar || !E || !E.carByName || !C.city || !C.city.arena) return;
    if (C.cityBoatyard && C.cityBoatyard.catalog) try { C.cityBoatyard.catalog(); } catch (e) {}
    for (const P of ports()) F.marinaSlots(P).forEach((S, i) => {
      const m = E.carByName(S.model); if (!m || m.name !== S.model) return;
      const c = C.cityMakeCar(S.x, S.z, S.heading, false, m, 0); if (!c) return;
      c.ai = false; c.v = 0; c.baseV = 0; c.road = null; c._marinaResident = true; c._seaCrewed = true;
      FLEET.push({ car: c, S, P, i, trip: null, wait: 30 + 140 * H(S.x, S.z, 3) });
    });
    // two that work: the longest that have open water off the end of their pier
    for (const P of ports()) FLEET.filter(f => f.P === P && P.sea && f.S.loa > 6 && f.S.end < f.S.pier.len * .55).slice(0, 2).forEach(f => { f.way = route(f); f.works = !!f.way; f.wait = 12 + 60 * H(f.S.z, f.S.x, 4); });
    people();
  }
  // before the first picture, with the traffic, as Gang City's marina does it (city/marina.js)
  function bind() {
    const o = C.spawnCityTraffic; if (!o || o._frontierBoats) return !!o;
    const w = function (n) { const r = o.apply(this, arguments); try { if (F.arena && C.city && C.city.arena === F.arena) fill(); } catch (e) { console.error("[marina]", e); } return r; };
    for (const k in o) w[k] = o[k];
    w._frontierBoats = true; C.spawnCityTraffic = w; return true;
  }
  bind();                                                                  // (when this file loads: the first cars are set down before the first frame)
  const mine = f => f.car.player || f.car.dead || f.car.stolen || f.car.owned || f.car._rentEnd;

  // ---- who is aboard ------------------------------------------------------------------------------------------------
  function node(car) {
    const G = car.group; if (!G || !window.THREE) return null;
    if (G.userData._marinaNode && G.userData._marinaNode.parent === G) return G.userData._marinaNode;
    const n = new THREE.Group(), s = G.scale.x || 1; n.scale.setScalar(1 / s); n.name = "crew"; n.userData.dynamic = true; G.add(n); return G.userData._marinaNode = n;
  }
  const WHO = [["skipper", .5, 0x24354f], ["deckhand", .25, 0xd8862c], ["fisherman", .3, 0x4a5232], ["deckhand", .25, 0x2f5a47]];
  function people() {
    if (!C.cityStaffPost || F._marinaPosted) return; F._marinaPosted = true;
    const at = (P, k) => FLEET.find(f => f.P.town === P.town && f.i === k);
    for (const P of ports()) {
      // on the boats that work, a man at the wheel; on every second of the others one who sits in the stern
      F.marinaSlots(P).forEach((S, i) => {
        const f0 = at(P, i), who = WHO[i % WHO.length]; if (!f0 || S.loa < 6 || !(f0.works || i % 2 === 0)) return;
        const helm = f0.works;
        C.cityStaffPost({
          venue: "harbour" + P.town, id: "harbour" + P.town + ":boat" + i, job: helm ? "skipper" : who[0], archetype: "laborer", x: S.x, z: S.z, face: 0, came: true, near: 130, far: 240,
          at: () => { const f = at(P, i); return f ? f.car.pos : S; },
          // (not on a boat he has taken, bought or rented, and nobody sits in the stern at night)
          alive: () => { const f = at(P, i), h = C.cityHour ? C.cityHour() : 12; return !!f && !mine(f) && !!(f.car.group && f.car.group.parent) && (helm || (h > 7 && h < 20)); },
          opts: { wealth: who[1], outfit: who[2], aggr: .12, name: undefined },
          attach: ped => {
            const f = at(P, i), n = f && node(f.car), A = C.npcLife, sp = f && C.marineHulls && C.marineHulls.specFor && C.marineHulls.specFor(f.car); if (!n || !A || !A.attach) return false;
            const y = sp && isFinite(sp.deckY) ? sp.deckY : .3, w = sp && sp.helm; ped._seatHold = true;
            return !!A.attach(ped, n, helm ? { x: w && isFinite(w.x) ? w.x : 0, y, z: w && isFinite(w.z) ? w.z - .35 : 0, yaw: 0, pose: "stand", state: "idle", floorBelow: 0 }
              : { x: S.beam * .22, y, z: -S.loa * .3, yaw: Math.PI * .5, pose: "sit", state: "sit", cushionH: .4, floorBelow: 0 });
          },
          release: (ped, why) => { if (why !== "gone" && why !== "dead") return false; if (C.cityUnseat) try { C.cityUnseat(ped, { state: ped.dead ? "dead" : "walk" }); } catch (e) {} if (!ped.dead) { ped.staffPost = null; ped.state = "walk"; ped.pause = .6; } return true; },
        });
      });
      // two on the planks: one mends and carries, one minds the pump
      const q = P.piers[0], put = (id, t, s, job) => C.cityStaffPost({ venue: "harbour" + P.town, id: "harbour" + P.town + ":" + id, job, archetype: "laborer", x: q.x + q.dx * q.len * t + q.dz * s, z: q.z + q.dz * q.len * t - q.dx * s, face: Math.atan2(q.dz * s, -q.dx * s), near: 130, far: 240,
        alive: () => { const h = C.cityHour ? C.cityHour() : 12; return h > 6 && h < 21; }, opts: { wealth: .25, aggr: .15 } });
      put("pump", .5, -.3, "fuel hand"); put("dock", .72, .7, "dockhand");
    }
  }

  // ---- out and home -------------------------------------------------------------------------------------------------
  const wrap = a => Math.atan2(sin(a), cos(a));
  function route(f) {
    const { S, P } = f, h = S.heading, off = S.end + 16, a = { x: S.x + sin(h) * off, z: S.z + cos(h) * off }, sea = P.sea, L = [a], n = 5, r = 90 + 70 * H(f.i, P.town, 8);
    const way = channel(P, a, sea); if (!way) return null;
    // down the channel, a ring of points about the open water, and the channel home
    L.push(...way); let at = sea;
    for (let i = 0; i < n; i++) { const t = i / n * 6.283 + h, p = { x: sea.x + sin(t) * r, z: sea.z + cos(t) * r }; if (clear(at, p) && clear(p, sea)) { L.push(p); at = p; } }
    L.push(...way.slice().reverse());
    return { L, k: 0, a };
  }
  /* THE WAY OUT OF A HARBOUR, round its corners: from the pier's end to the open water over squares of twenty metres that
     keep off the shore (the more the better), then the corners that are needed and no more. Worked out once a boat. */
  function channel(P, a, b) {
    if (clear(a, b)) return [b];
    const Q = 20, key = (i, j) => i * 4096 + j, i0 = Math.round(a.x / Q), j0 = Math.round(a.z / Q), i1 = Math.round(b.x / Q), j1 = Math.round(b.z / Q), cost = new Map([[key(i0 + 999, j0 + 999), 0]]), from = new Map(), open = [[0, i0, j0]], done = new Set();
    for (let n = 0; open.length && n < 6000; n++) {
      let m = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[m][0]) m = k;
      const [, i, j] = open.splice(m, 1)[0], K = key(i + 999, j + 999); if (done.has(K)) continue; done.add(K);
      if (i === i1 && j === j1) {
        const pts = [b]; for (let k = from.get(K); k && from.get(k.K); k = from.get(k.K)) pts.push({ x: k.i * Q, z: k.j * Q });
        pts.reverse(); const out = []; let c = a, k = 0;
        while (k < pts.length) { let t = k; for (let u = pts.length - 1; u > k; u--) if (clear(c, pts[u], 16)) { t = u; break; } out.push(c = pts[t]); k = t + 1; }
        return out;
      }
      for (let di = -1; di < 2; di++) for (let dj = -1; dj < 2; dj++) {
        if (!di && !dj) continue; const u = i + di, v = j + dj, K2 = key(u + 999, v + 999), s = F.coast(u * Q, v * Q); if (s > -14 || done.has(K2)) continue;
        const w = cost.get(K) + hyp(di, dj) * (1 + Math.max(0, 45 + s) / 14); if (w >= (cost.get(K2) || 1e9)) continue;
        cost.set(K2, w); from.set(K2, { K, i, j }); open.push([w + hyp(i1 - u, j1 - v), u, v]);
      }
    }
    return null;
  }
  // is the way from the pier to the open water clear of land
  const clear = (a, b, m) => { const n = Math.ceil(hyp(b.x - a.x, b.z - a.z) / 20); for (let i = 0; i <= n; i++) if (F.coast(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n) > -(m || 9)) return false; return true; };
  function sail(f, dt) {
    const c = f.car, S = f.S, T = f.trip, p = c.pos, G = c.group;
    const place = (x, z, h, v) => { p.x = x; p.z = z; c.heading = h; c.v = v; G.position.x = x; G.position.z = z; G.rotation.y = h; };
    if (T.home) {
      // off the end of the pier he turns her on the spot, then brings her in backwards along her own line
      const dx = T.a.x - S.x, dz = T.a.z - S.z, len = hyp(dx, dz), e = wrap(S.heading - c.heading);
      if (T.d == null) {
        const m = Math.min(1, dt * .8), t = Math.min(Math.abs(e), .42 * dt) * Math.sign(e); place(p.x + (T.a.x - p.x) * m, p.z + (T.a.z - p.z) * m, c.heading + t, 0);
        if (Math.abs(e) < .02 && hyp(T.a.x - p.x, T.a.z - p.z) < .4) T.d = 1;
      } else {
        const v = 1.5 * Math.min(1, .15 + T.d * len / 8); T.d = Math.max(0, T.d - v * dt / len); place(S.x + dx * T.d, S.z + dz * T.d, S.heading, -v);
        if (T.d <= 0) { place(S.x, S.z, S.heading, 0); f.trip = null; f.wait = 90 + 160 * H(C.now | 0, f.i, 6); }
      }
      return;
    }
    const q = T.L[T.k] || T.a, last = T.k >= T.L.length;
    const d = C.marineAutopilot(c, dt, { x: q.x, z: q.z, speed: T.k === 0 || last || F.coast(p.x, p.z) > -45 ? 3.5 : f.S.loa > 10 ? 6.5 : 9, arrive: 5, stop: false });
    if (last) { if (hyp(p.x - q.x, p.z - q.z) < 9) { T.home = true; c.v = 0; } } else if (d < 0 || hyp(p.x - q.x, p.z - q.z) < (F.coast(p.x, p.z) > -45 ? 9 : 18)) T.k++;
  }
  let slow = 0, heal = 0;
  C.onUpdate && C.onUpdate(38.2, dt => {                                  // (before the water lifts the hulls: water_buoyancy.js 38.5)
    if (!bound) bound = bind();
    // (the world may have been set up by a road of its own, or its cars swept away since: then the boats are laid again)
    if (g.mode === "city" && F.arena && C.city && C.city.arena === F.arena && C.cityCars && (heal += dt) > 2) { heal = 0; if (!FLEET.length || !FLEET.some(f => f.car.player || C.cityCars.includes(f.car))) try { fill(); } catch (e) { console.error("[marina]", e); } }
    if (g.mode !== "city" || !FLEET.length || !C.player || !C.player.pos || !(dt > 0)) return;
    const p = C.player.pos, hour = C.cityHour ? C.cityHour() : 12; slow += dt; const tick = slow > .5; const step = slow; if (tick) slow = 0;
    for (const f of FLEET) {
      const c = f.car;
      if (tick && c._rentEnd && C.now > c._rentEnd && !c.player) { c._rentEnd = 0; c.owned = false; c.stolen = false; }
      if (!f.works) continue;
      if (mine(f)) { f.trip = null; f.works = false; continue; }
      if (f.trip) { if (hyp(c.pos.x - p.x, c.pos.z - p.z) < 1500) sail(f, Math.min(dt, .05)); continue; }
      if (!tick || hyp(f.S.x - p.x, f.S.z - p.z) > 900 || hour < 6 || hour > 20) continue;
      if ((f.wait -= step) > 0 || !C.marineAutopilot) continue;
      const T = { L: f.way.L, a: f.way.a, k: 0, t: 0 };
      f.trip = T;
    }
    if (tick) offer();
  });

  // ---- for a day ----------------------------------------------------------------------------------------------------
  // the broker of city/boatyard.js is a person: this hangs on him beside his own words, while a boat of the kind lies free
  const free = () => { const d = F.marinaDesk(); return d && FLEET.find(f => f.S.model === RENT[0] && !mine(f) && !f.trip && f.P.desk === d); };
  const rented = () => FLEET.find(f => f.car._rentEnd > C.now);
  function offer() {
    const I = C.interactions, d = F.marinaDesk(), p = C.player.pos; if (!d || !I || !I.registerFor || hyp(d.x - p.x, d.z - p.z) > 40) return;
    const b = (C.cityPeds || []).find(q => q && !q.dead && q.job === "yacht broker" && hyp(q.pos.x - d.x, q.pos.z - d.z) < 12); if (!b || b._rents) return; b._rents = true;
    I.registerFor(b, {
      id: "broker-rent", prio: 88, forceYes: true, campaignSafe: true, label: () => "Rent $" + RENT[1], canShow: () => !rented() && !!free(),
      onSelect: () => {
        const f = free(), W = C.city; if (!f) return;
        if (W && W.spend && !W.spend(RENT[1])) { C.citySay && C.citySay(b, "That's " + RENT[1] + " dollars a day.", null, { force: true }); return; }
        f.car.owned = true; f.car.stolen = false; f.car._rentEnd = C.now + 150000;                                  // (a day of the money's clock: city/pace.js)
        f.works = false;
        C.citySay && C.citySay(b, "It's the speedboat at the end of the pier. Have it back by tomorrow.", null, { force: true });
        C.fullMap && C.fullMap.setWaypoint && C.fullMap.setWaypoint(f.S.x, f.S.z, "Your boat");
      },
    });
  }
  F.marinaPump = (x, z, r) => { for (const P of ports()) if (P.pump && hyp(P.pump.x - x, P.pump.z - z) < r) return P.pump; return null; };

  // ---- gulls: over the boat that is under way, or round the end of the pier --------------------------------------------
  const BN = 9, birds = []; let fl = null, ax = 0, az = 0, ay = 9, set = false;
  C.onAlways && window.THREE && C.onAlways(99.76, dt => {
    const K = C.birdKit, c = C.camera && C.camera.position, P = c && F.arena && C.city && C.city.arena === F.arena && ports().find(q => hyp(q.x - c.x, q.z - c.z) < 520);
    if (!P || !K || !K.flock || !C.loftKit) { if (fl) { fl.mesh.visible = fl.far.visible = false; } set = false; return; }
    if (!fl) { if (K.ready && !K.ready("gull")) return; fl = K.flock("gull", BN, { name: "harbour gulls" }); for (const m of [fl.mesh, fl.far]) { m.userData.dynamic = true; F.arena.root.add(m); } }
    else if (fl.mesh.parent !== F.arena.root) for (const m of [fl.mesh, fl.far]) F.arena.root.add(m);
    if (g.state !== "playing") return;
    dt = Math.min(.05, dt || .016);
    const s = FLEET.find(f => f.P === P && f.trip && f.car.v > 1.5), q = P.piers[0], t = s ? s.car.pos : { x: q.x + q.dx * q.len, z: q.z + q.dz * q.len };
    if (!set) { ax = t.x; az = t.z; set = true; }
    { const d = hyp(t.x - ax, t.z - az), v = Math.min(d, 11 * dt); if (d > .01) { ax += (t.x - ax) / d * v; az += (t.z - az) / d * v; } }
    const M = F._gm || (F._gm = new THREE.Matrix4()), Q = F._gq || (F._gq = new THREE.Quaternion()), E = F._ge || (F._ge = new THREE.Euler(0, 0, 0, "YXZ")), V = F._gv || (F._gv = new THREE.Vector3()), O = F._go || (F._go = new THREE.Vector3(1, 1, 1));
    fl.begin();
    for (let i = 0; i < BN; i++) {
      const b = birds[i] || (birds[i] = { a: i * 2.4, r: 7 + 9 * H(i, 1, 21), h: 6 + 7 * H(i, 2, 21), w: (i % 3 ? 1 : -1) * (.42 + .2 * H(i, 3, 21)), st: {}, P: {} });
      b.a += b.w * dt; const r = b.r * (1 + .25 * sin(b.a * .37 + i)), x = ax + cos(b.a) * r, z = az + sin(b.a) * r, y = b.h + 1.6 * sin(b.a * .6 + i * 2);
      K.clock("gull", b.st, dt, { climb: b.w * cos(b.a * .6 + i * 2) }); K.params("gull", "glide", b.st.phase, b.P); b.P.flap = b.st.flap;
      // (nose +X: along the circle, leaning into it)
      const yaw = Math.atan2(-cos(b.a) * b.w, -sin(b.a) * b.w); E.set(-K.bank(Math.abs(b.w) * r, b.w), yaw, 0); Q.setFromEuler(E);
      fl.add(M.compose(V.set(x, y, z), Q, O), b.P, hyp(x - c.x, z - c.z) > 45);
    }
    fl.end();
  });
  F.marinaAudit = () => ({ ports: ports().map(P => ({ name: P.name, slots: F.marinaSlots(P).length, desk: P.desk, pump: P.pump })), fleet: FLEET.map(f => ({ m: f.S.model, works: !!f.works, out: !!f.trip, home: !!(f.trip && f.trip.home), x: f.car.pos.x, z: f.car.pos.z })) });
  F._marina = { FLEET, sail, route, fill };
})(window.CBZ);
