/* ============================================================
   world/isles_sea.js — WHO ELSE IS OUT THERE.

   THE FERRIES. Four boats on three lines, on a timetable that is a plain
     function of the clock: where a ferry is at any second can be asked, so
     nobody drives her, she is never lost, and the board at the pier is
     always right. She backs off the pier on three blasts, swings, goes over
     at eighteen metres a second, comes round into the harbor and lies
     alongside for two minutes or more. Walk on over the gangway, walk about,
     pay the man, sit down. Or wait for her on the bench.
         Port Royal <-> Highgate           Port Royal <-> Ironworks
         Port Royal -> Palm Cay -> Saint Anne -> Port Royal (two boats)
   THE FREIGHTERS. Two of them on a lane that rounds the middle of the
     group. They are slow to turn: one short blast and she comes right for
     you if she has the time, five if she has not.
   THE SMALL CRAFT. Whatever island you are at has its own boats out:
     skiffs with lines down, a trawler working a ledge, sloops on the wind,
     somebody at anchor (world/sea_craft.js drives them). They get out of a
     ferry's way, and the open ones run for the beach when a squall is
     coming.
   THE MARKS. Red cones to starboard and green cans to port on the way in,
     each on its own chain, each with its own light at night.
   THE POD. Between the islands dolphins come to a boat's bow and leap in
     the wave she pushes.
   THE GULLS. They sit where nobody goes, trail whoever is hauling fish, and
     wheel and drop over a shoal: a white knot of birds is fish.

     CBZ.islesSea.boot(root, isles, origin) / .leave()
     CBZ.islesSea.boats            every scheduled hull {name, state, car}
     CBZ.islesSea.at(boat, S, out) where she is at second S of the calendar
     CBZ.islesSea.next(stop, S)    the sailings from a pier, soonest first
     CBZ.islesSea.pier(T, ctx) / .pierFar(T)    built with its island
     CBZ.isleBirdsUp(x, z, r)      something frightened them
     CBZ.islesHullAt(x, y, z) / CBZ.islesHullShot(rec, x, y, z, n)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE, MODE = "archipelago", PI = Math.PI, TAU = PI * 2, SEA = -0.8, DAY = 2880;
  const PHONE = CBZ.deviceClass === "phone";
  const g = CBZ.game || {};
  const wrap = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };
  const mod = function (a, n) { return ((a % n) + n) % n; };
  const ss = function (a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const live = function () { return ST.on && CBZ.game && CBZ.game.mode === MODE; };
  const now = function () { return (CBZ.dayTime ? CBZ.dayTime() : 0) * DAY; };
  const seaAt = function (x, z) { return CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(x, z) : SEA; };
  const ground = function (x, z) { return CBZ.archipelago ? CBZ.archipelago.groundAt(x, z) : -62; };
  const unseen = function (x, z) { return !CBZ.leave || !CBZ.leave.unseen || safe(function () { return CBZ.leave.unseen({ x: x, y: 1, z: z }); }, true); };
  const murk = function () { return CBZ.islesWeather ? CBZ.islesWeather.murk || 0 : 0; };
  const ST = { on: false, root: null, stops: {}, piers: [], boats: [], drops: [], loose: [], stock: null, first: true };

  /* ======================================================================
     THE TRACKS. A leg is a list of poses joined by the shortest way a ship
     can go between two of them (an arc, a straight, an arc), sampled every
     fourteen metres, with a speed at every sample: the cruise, less in a
     turn, less while she gathers way and while she takes it off.
  ====================================================================== */
  function bend(L, a, b, r, step) {
    // (x, z, h): forward is (sin h, cos h); left is h growing
    const A = { u: a.z, v: a.x, h: a.h }, B = { u: b.z, v: b.x, h: b.h };
    const mid = function (p, s) { return [p.u - s * r * Math.sin(p.h), p.v + s * r * Math.cos(p.h)]; };
    let best = null;
    for (const s0 of [1, -1]) for (const s1 of [1, -1]) {
      const c0 = mid(A, s0), c1 = mid(B, s1), du = c1[0] - c0[0], dv = c1[1] - c0[1], d = Math.hypot(du, dv); let f, run;
      if (s0 === s1) { f = d < 1e-6 ? A.h : Math.atan2(dv, du); run = d; }
      else { if (d < 2 * r) continue; f = Math.atan2(dv, du) + s0 * Math.asin(2 * r / d); run = Math.sqrt(d * d - 4 * r * r); }
      let t0 = mod(s0 * (f - A.h), TAU), t1 = mod(s1 * (B.h - f), TAU); if (t0 > TAU - 1e-4) t0 = 0; if (t1 > TAU - 1e-4) t1 = 0;
      const all = r * (t0 + t1) + run; if (!best || all < best.all) best = { all: all, s0: s0, s1: s1, c0: c0, c1: c1, f: f, run: run, t0: t0, t1: t1 };
    }
    const Q = best, put = function (u, v, h, turn) { L.x.push(v); L.z.push(u); L.h.push(h); L.turn.push(turn); };
    const arc = function (c, s, h0, t, last) { const n = Math.ceil(t * r / step); for (let i = 0; i < n + (last ? 1 : 0); i++) { const h = h0 + s * t * (n ? i / n : 1); put(c[0] + s * r * Math.sin(h), c[1] - s * r * Math.cos(h), h, n > 0); } };
    arc(Q.c0, Q.s0, A.h, Q.t0, false);
    const u0 = Q.c0[0] + Q.s0 * r * Math.sin(Q.f), v0 = Q.c0[1] - Q.s0 * r * Math.cos(Q.f), n = Math.max(1, Math.ceil(Q.run / step)); for (let i = 0; i < n; i++) put(u0 + Math.cos(Q.f) * Q.run * i / n, v0 + Math.sin(Q.f) * Q.run * i / n, Q.f, false);
    arc(Q.c1, Q.s1, Q.f, Q.t1, true);
  }
  function track(poses, o) {
    const L = { x: [], z: [], h: [], turn: [] }; for (let i = 0; i + 1 < poses.length; i++) bend(L, poses[i], poses[i + 1], o.r, o.step || 14);
    // (where two bends meet there are two samples in one place: one of them goes)
    const X = [], Z = [], H = [], C = []; for (let i = 0; i < L.x.length; i++) { const k = X.length - 1; if (k >= 0 && Math.hypot(L.x[i] - X[k], L.z[i] - Z[k]) < 0.05) { H[k] = L.h[i]; continue; } X.push(L.x[i]); Z.push(L.z[i]); H.push(L.h[i]); C.push(L.turn[i] ? Math.min(o.v, o.turn * o.r) : o.v); }
    const n = X.length, S = new Float64Array(n), V = new Float64Array(n), W = new Float64Array(n);
    for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
    for (let i = 0; i < n; i++) V[i] = C[i]; if (!o.loop) { V[0] = 0.5; V[n - 1] = 0.35; }
    for (let i = 1; i < n; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] * V[i - 1] + 2 * o.a * (S[i] - S[i - 1]))); for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] * V[i + 1] + 2 * o.a * (S[i + 1] - S[i])));
    for (let i = 1; i < n; i++) W[i] = W[i - 1] + 2 * (S[i] - S[i - 1]) / (V[i] + V[i - 1]);
    return { x: X, z: Z, h: H, S: S, V: V, W: W, n: n, len: S[n - 1], secs: W[n - 1] };
  }
  function along(q, s, out) {
    let a = 0, b = q.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (q.W[m] <= s) a = m; else b = m; }
    const d = q.W[b] - q.W[a] || 1, k = Math.max(0, Math.min(1, (s - q.W[a]) / d)), va = q.V[a], vb = q.V[b], m = Math.min(1, (va * k + (vb - va) * k * k / 2) / ((va + vb) / 2 || 1));
    out.x = q.x[a] + (q.x[b] - q.x[a]) * m; out.z = q.z[a] + (q.z[b] - q.z[a]) * m; out.h = q.h[a] + wrap(q.h[b] - q.h[a]) * m; out.v = va + (vb - va) * k; return out;
  }

  /* ---- THE PIERS: where, off the plan of each harbor ----------------------- */
  // off the pier stern first: how far, how fast she gathers way, how fast she goes
  const BACK = { d: 98, a: 0.22, v: 3.4 }; BACK.secs = BACK.d / BACK.v + BACK.v / BACK.a;
  function stopOf(I) {
    const P = I.terrain && I.terrain.plan, H = P && P.harbour; if (!H) return null; const Q = H.quay, bx = Q.x0 - 24, bz = Q.z1 + 5.1;
    const s = { id: I.id, name: I.name, I: I, x: bx, z: bz, top: Q.top, x0: Q.x0 - 46, x1: Q.x0, z0: Q.z1 - 5, z1: Q.z1, light: H.light };
    s.out = { x: bx - 95, z: bz + 24, h: 0 }; s.into = { x: bx - 170, z: bz, h: PI / 2 }; s.berth = { x: bx, z: bz, h: PI / 2 };
    s.east = { x: bx + 60, z: bz + 300, h: PI / 2 }; s.west = { x: bx, z: bz + 300, h: -PI / 2 }; s.down = { x: I.x - I.R - 170, z: I.z, h: 0 }; s.up = { x: I.x - I.R - 170, z: I.z, h: PI };
    return s;
  }
  const FERRY = { v: 18, a: 0.22, r: 115, turn: 0.115 };
  // (from, period, and per leg: from, to, the poses on the way, when in the period she goes; all in seconds, 120 to the hour)
  const LINES = [
    { id: "highgate", from: [720], period: 1440, legs: [["port-royal", "highgate", "a.east", 0], ["highgate", "port-royal", "b.west", 720]] },
    { id: "ironworks", from: [1200], period: 1440, legs: [["port-royal", "ironworks", "b.down", 0], ["ironworks", "port-royal", "a.up", 720]] },
    { id: "windward", from: [240, 1680], period: 2880, legs: [["port-royal", "palm-cay", "b.west", 0], ["palm-cay", "saint-anne", "b.down", 960], ["saint-anne", "port-royal", "a.east", 2160]] },
  ];
  // the freighters' round: twenty-odd kilometres about the middle of the group, once a day
  const LANE = [[-1000, 1350, PI / 2], [3000, 1250, PI / 2], [4900, -500, PI], [3300, -3200, -PI / 2], [-1200, -1750, -PI / 2], [-4500, -300, 0], [-3000, 1500, PI / 2], [-1000, 1350, PI / 2]];
  function timetable(isles, origin) {
    ST.stops = {}; ST.piers = []; for (const I of isles) { const s = stopOf(I); if (s) { ST.stops[I.id] = s; ST.piers.push(s); } }
    ST.boats = []; ST.lines = [];
    for (const L of LINES) {
      if (!L.legs.every(function (q) { return ST.stops[q[0]] && ST.stops[q[1]]; })) continue;
      const legs = L.legs.map(function (q) { const a = ST.stops[q[0]], b = ST.stops[q[1]], w = q[2].split("."), via = (w[0] === "a" ? a : b)[w[1]]; return { a: a, b: b, go: q[3], q: track([a.out, via, b.into, b.berth], FERRY) }; });
      const line = { id: L.id, period: L.period, legs: legs }; ST.lines.push(line);
      L.from.forEach(function (f, k) { ST.boats.push(ship("ferry", line, f, "ferry:" + L.id + k)); });
    }
    const lane = LANE.map(function (p) { return { x: origin.x + p[0], z: origin.z + p[1], h: p[2] }; }), len = track(lane, { r: 260, v: 1, a: 1, turn: 1, loop: true, step: 20 }).len;
    const round = { id: "freight", period: DAY, lane: track(lane, { r: 260, v: len / DAY, a: 1, turn: 1, loop: true, step: 20 }) }; ST.lines.push(round);
    for (const f of [300, 1740]) ST.boats.push(ship("freighter", round, f, "freighter:" + f));
  }
  function ship(kind, line, from, id) { return { id: id, kind: kind, line: line, from: from, period: line.period, L: kind === "ferry" ? 34 : 140, B: kind === "ferry" ? 9 : 22, q: { x: 0, z: 0, h: 0, v: 0, lies: false, leg: 0, left: 0, wait: 0 }, car: null, men: [], pax: [], full: false, lost: -1, side: 0, sv: 0, horn: 0, told: null }; }

  function at(b, S, out) {
    out = out || {}; const u = mod(S - b.from, b.period);
    if (b.kind !== "ferry") { along(b.line.lane, u * b.line.lane.secs / b.period, out); out.lies = false; out.leg = 0; out.left = out.wait = 0; out.back = false; return out; }
    const L = b.line.legs; let i = L.length - 1; while (i > 0 && L[i].go > u) i--;
    const l = L[i], s = u - l.go, end = (i + 1 < L.length ? L[i + 1].go : b.period) - l.go; out.leg = i; out.back = false;
    if (s < BACK.secs) {
      // stern first off the pier, and round to face the sea
      const t = s, ta = BACK.v / BACK.a, d = t < ta ? BACK.a * t * t / 2 : t > BACK.secs - ta ? BACK.d - BACK.a * (BACK.secs - t) * (BACK.secs - t) / 2 : BACK.v * (t - ta / 2), f = d / BACK.d, a = l.a;
      out.x = a.x + (a.out.x - a.x) * f; out.z = a.z + (a.out.z - a.z) * f * f; out.h = PI / 2 * (1 - ss(0.34, 1, f)); out.v = -Math.min(BACK.v, Math.min(t, BACK.secs - t) * BACK.a); out.back = true;
    } else along(l.q, Math.min(s - BACK.secs, l.q.secs), out);
    const trip = BACK.secs + l.q.secs; out.lies = s >= trip; if (out.lies) out.v = 0;
    out.left = Math.max(0, trip - s); out.wait = Math.max(0, end - s); out.stop = out.lies ? l.b.id : null; return out;
  }
  // the sailings from a pier: {in, go, to, b}, the soonest to go first
  function next(id, S) {
    const out = [];
    for (const b of ST.boats) if (b.kind === "ferry") b.line.legs.forEach(function (l, i) {
      if (l.b.id !== id) return; const L = b.line.legs, j = (i + 1) % L.length, inn = l.go + BACK.secs + l.q.secs, go = L[j].go + (j <= i ? b.period : 0); let n = Math.ceil((S - b.from - go) / b.period);
      for (let k = 0; k < 2; k++, n++) out.push({ b: b, in: b.from + n * b.period + inn, go: b.from + n * b.period + go, to: L[j].b, on: L[(j + 1) % L.length].b });
    });
    return out.sort(function (p, q) { return p.go - q.go; });
  }
  const hour = function (S) { return mod(S / 120 + 6, 24); };
  const text = function (S) { return CBZ.clock && CBZ.clock.textAt ? CBZ.clock.textAt(hour(S)) : Math.floor(hour(S)) + ":00"; };

  /* ======================================================================
     THE PIER, built with its island (world/island_landmarks.js calls it).
     It runs west from the quay's corner on its own piles; the boat lies on
     its south side and her deck is a half metre below it, so the gangway is
     cut into the planks and goes down to her sill.
  ====================================================================== */
  const PLANK = [0.225, 0.195, 0.155], PLANK_D = [0.15, 0.125, 0.095], PILE = [0.085, 0.066, 0.050], TAR = [0.022, 0.021, 0.021], NAVY = [0.030, 0.072, 0.125], WHITE = [0.62, 0.61, 0.57], YEL = [0.50, 0.33, 0.035], IRON = [0.035, 0.036, 0.04], ROOF = [0.095, 0.125, 0.130], CREAM = [0.52, 0.47, 0.36];
  function pier(T, ctx) {
    const P = T.plan, Q = P && P.harbour && P.harbour.quay, KT = CBZ.islandLandmarks && CBZ.islandLandmarks.kit; if (!Q || !KT) return;
    const K = CBZ.isleKit(), x0 = Q.x0 - 46, x1 = Q.x0 + 0.3, z0 = Q.z1 - 5, z1 = Q.z1, Y = Q.top, bx = Q.x0 - 24, gw = 1.3, hz = z1 - 2.2, H = CBZ.hash01;
    // the planks, laid across, cut away for the gangway
    for (let i = 0, x = x0; x < x1 - 0.01; i++, x += 0.42) { const xm = x + 0.2, hole = Math.abs(xm - bx) < gw, b = hole ? hz : z1, k = 0.78 + 0.34 * H(i, 3, 0xd1), q = i % 7 === 3 ? PLANK_D : PLANK; K.box(xm, Y - 0.05, (z0 + b) / 2, 0.385, 0.1, b - z0, [q[0] * k, q[1] * k, q[2] * k]); }
    KT.deck(x0, bx - gw, z0, z1, Y); KT.deck(bx + gw, x1, z0, z1, Y); KT.deck(bx - gw, bx + gw, z0, hz, Y);
    for (const z of [z0 + 0.4, (z0 + z1) / 2 - 0.3, z1 - 0.3]) for (const s of [[x0, bx - gw], [bx + gw, x1]]) K.box((s[0] + s[1]) / 2, Y - 0.26, z, s[1] - s[0], 0.32, 0.26, PILE); K.box(bx, Y - 0.26, z0 + 0.4, gw * 2, 0.32, 0.26, PILE);
    for (let x = x0 + 0.5; x < x1 - 1; x += 5) { for (const z of [z0 + 0.4, z1 - 0.3]) { if (z > z1 - 1 && Math.abs(x - bx) < gw + 0.3) continue; const g0 = T.groundAt(x, z); K.cyl(x, g0 - 1, z, 0.19, 0.17, Y - 0.1 - g0 + 1, 8, PILE); K.cyl(x, SEA - 0.5, z, 0.205, 0.2, 0.9, 8, [0.055, 0.062, 0.034]); } K.beam([x, Y - 0.5, z0 + 0.4], [x, SEA + 0.1, z1 - 0.3], 0.12, 0.2, PILE); K.beam([x, SEA + 0.1, z0 + 0.4], [x, Y - 0.5, z1 - 0.3], 0.12, 0.2, PILE); }
    // the piles she lies on, with their rubber, standing proud of the planks
    for (const dx of [-15, -10.5, -6, 6, 10.5, 15]) { const x = bx + dx, g0 = T.groundAt(x, z1 + 0.1); K.cyl(x, g0 - 1, z1 + 0.06, 0.2, 0.18, Y + 1.15 - g0 + 1, 8, PILE); K.cyl(x, Y + 0.9, z1 + 0.06, 0.2, 0.2, 0.26, 8, WHITE); K.box(x, Y - 0.62, z1 + 0.19, 0.34, 1.7, 0.16, TAR); KT.solidBox(x - 0.2, x + 0.2, z1 - 0.12, z1 + 0.24, Y - 0.2, Y + 1.15); }
    for (const dx of [-17.5, 17.5]) { K.cyl(bx + dx, Y, z1 - 0.8, 0.17, 0.14, 0.42, 8, IRON); K.cyl(bx + dx, Y + 0.38, z1 - 0.8, 0.24, 0.24, 0.1, 8, IRON); KT.solidBox(bx + dx - 0.18, bx + dx + 0.18, z1 - 0.98, z1 - 0.62, Y, Y + 0.45); }
    // the gangway: ribbed, a rail each side, down to where her sill comes
    const gz = z1 + 0.27, gy = 0.27, n = 12; for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; K.box(bx, Y + (gy - Y) * f - 0.04, hz + (gz - hz) * f, gw * 2 - 0.06, 0.07, (gz - hz) / n - 0.02, i & 1 ? [0.14, 0.145, 0.15] : [0.11, 0.115, 0.12]); }
    K.box(bx, gy + 0.005, gz - 0.06, gw * 2 - 0.06, 0.03, 0.16, YEL); KT.deck(bx - gw, bx + gw, hz, gz, Y, { z0: hz, z1: gz, y0: Y, y1: gy });
    for (const s of [-1, 1]) { K.beam([bx + s * gw, Y + 1.0, hz - 0.1], [bx + s * gw, Y + 0.88, z1 - 0.1], 0.06, 0.06, YEL); for (const z of [hz, (hz + z1) / 2, z1 - 0.1]) K.cyl(bx + s * gw, Y - 0.35, z, 0.03, 0.03, 1.3, 6, YEL); KT.solidBox(bx + s * gw - 0.04, bx + s * gw + 0.04, hz - 0.1, z1 - 0.06, Y - 0.4, Y + 1.0); }
    K.box(bx + gw + 0.11, Y + 0.52, hz - 0.14, 0.14, 1.04, 0.14, NAVY); KT.solidBox(bx + gw + 0.04, bx + gw + 0.18, hz - 0.21, hz - 0.07, Y, Y + 1.04); K.box(bx - gw - 0.11, Y + 0.45, hz - 0.14, 0.12, 0.9, 0.12, NAVY);
    // a rail along the north side and the west end; a ladder down it for whoever is in the water
    const rail = function (ax, az, cx, cz) { const L = Math.hypot(cx - ax, cz - az), m = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i <= m; i++) K.box(ax + (cx - ax) * i / m, Y + 0.52, az + (cz - az) * i / m, 0.09, 1.04, 0.09, WHITE); K.beam([ax, Y + 1.02, az], [cx, Y + 1.02, cz], 0.12, 0.05, WHITE); K.beam([ax, Y + 0.55, az], [cx, Y + 0.55, cz], 0.04, 0.09, WHITE); KT.solidBox(Math.min(ax, cx) - 0.05, Math.max(ax, cx) + 0.05, Math.min(az, cz) - 0.05, Math.max(az, cz) + 0.05, Y, Y + 1.04); };
    rail(x0 + 0.1, z0 + 0.1, x1 - 1.2, z0 + 0.1); rail(x0 + 0.1, z0 + 0.1, x0 + 0.1, z1 - 2.6);
    const lz = z1 - 1.7; for (const s of [-0.24, 0.24]) K.beam([x0 - 0.12, SEA - 1.6, lz + s], [x0 - 0.12, Y + 0.95, lz + s], 0.05, 0.05, IRON); for (let y = SEA - 1.4; y < Y; y += 0.3) K.box(x0 - 0.12, y, lz, 0.045, 0.045, 0.46, IRON); ctx.ladders.push({ x: x0 - 0.12, z: lz, nx: -1, nz: 0, y0: SEA - 1.4, y1: Y, stand: 0.42, top: { x: x0 + 0.8, z: lz }, bottom: { x: x0 - 0.95, z: lz }, tag: "isle-pier" });
    // the shelter: a roof on posts, glazed to the north, a long bench, the board at its end
    const sx = bx + 9.5, sw = 8, sz = z0 + 1.45, sd = 2.3; for (const a of [-1, 1]) for (const b of [-1, 1]) { const px = sx + a * (sw / 2 - 0.12), pz = sz + b * (sd / 2 - 0.1); K.box(px, Y + 1.3, pz, 0.14, 2.6, 0.14, NAVY); KT.solidBox(px - 0.09, px + 0.09, pz - 0.09, pz + 0.09, Y, Y + 2.6); }
    K.gable(sx, Y + 2.6, sz, sw + 0.9, 0.62, sd + 1.0, ROOF, WHITE); K.box(sx, Y + 2.55, sz, sw + 0.5, 0.1, sd + 0.5, WHITE); for (const a of [-1, 1]) K.box(sx + a * (sw / 2 + 0.2), Y + 2.46, sz, 0.05, 0.22, sd + 0.5, NAVY); K.box(sx, Y + 2.46, sz + sd / 2 + 0.24, sw + 0.5, 0.22, 0.05, NAVY);
    K.box(sx, Y + 0.45, sz - sd / 2 + 0.1, sw - 0.3, 0.9, 0.06, NAVY); for (let i = 0; i <= 5; i++) K.box(sx - sw / 2 + 0.15 + (sw - 0.3) * i / 5, Y + 1.7, sz - sd / 2 + 0.1, 0.06, 1.6, 0.06, WHITE); KT.solidBox(sx - sw / 2, sx + sw / 2, sz - sd / 2 + 0.05, sz - sd / 2 + 0.15, Y, Y + 2.5);
    const by = Y + 0.45, bz = sz - sd / 2 + 0.52; for (const s of [-0.13, 0.05, 0.21]) K.box(sx + 0.6, by - 0.02, bz + s, sw - 2.4, 0.05, 0.14, CREAM); K.box(sx + 0.6, by + 0.38, bz - 0.27, sw - 2.4, 0.3, 0.05, CREAM); for (const s of [-1, 0, 1]) K.box(sx + 0.6 + s * (sw / 2 - 1.5), Y + 0.21, bz, 0.08, 0.42, 0.42, IRON); KT.solidBox(sx + 0.6 - (sw - 2.4) / 2, sx + 0.6 + (sw - 2.4) / 2, bz - 0.28, bz + 0.26, Y, by);
    for (const d of [-2, -0.7, 0.6, 1.9]) ctx.seats.push({ x: sx + 0.6 + d, y: Y, z: bz, face: 0, h: 0.46 });
    ctx.lamps.push({ x: sx - 1.6, y: Y + 2.42, z: sz, r: 0.1, rgb: [1, 0.82, 0.55] }, { x: sx + 2, y: Y + 2.42, z: sz, r: 0.1, rgb: [1, 0.82, 0.55] });
    for (const dx of [-19, -5.4, 20]) { const lx = bx + dx, lz2 = z0 + 0.45; K.cyl(lx, Y, lz2, 0.07, 0.05, 3.7, 8, NAVY); K.beam([lx, Y + 3.65, lz2], [lx, Y + 3.75, lz2 + 1.1], 0.05, 0.05, NAVY); K.cyl(lx, Y + 3.55, lz2 + 1.1, 0.24, 0.08, 0.2, 8, NAVY); ctx.lamps.push({ x: lx, y: Y + 3.5, z: lz2 + 1.1, r: 0.12, rgb: [1, 0.80, 0.5] }); KT.solidBox(lx - 0.09, lx + 0.09, lz2 - 0.09, lz2 + 0.09, Y, Y + 3.7); }
    // a lifebuoy on its board, some freight somebody has not come for
    K.box(bx - 9, Y + 0.95, z0 + 0.2, 0.8, 0.9, 0.05, WHITE); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, b = (i + 1) / 10 * TAU; K.beam([bx - 9 + Math.cos(a) * 0.3, Y + 0.95 + Math.sin(a) * 0.3, z0 + 0.27], [bx - 9 + Math.cos(b) * 0.3, Y + 0.95 + Math.sin(b) * 0.3, z0 + 0.27], 0.1, 0.1, i % 5 < 2 ? [0.50, 0.06, 0.03] : WHITE); }
    for (const c of [[-13, 0.95, 0.7, 0.8], [-12.1, 0.8, 0.55, 0.6], [-12.9, 0.8, 1.25, 0.55]]) { const up = c[2] > 1; K.box(bx + c[0], Y + (up ? 0.98 : c[2] / 2), z0 + 0.85, c[1], up ? 0.5 : c[2], c[3], [0.21, 0.155, 0.09]); K.box(bx + c[0], Y + (up ? 1.0 : c[2] / 2), z0 + 0.85, c[1] + 0.02, 0.07, c[3] + 0.02, [0.13, 0.09, 0.05]); } KT.solidBox(bx - 13.5, bx - 11.7, z0 + 0.4, z0 + 1.3, Y, Y + 0.75);
    const m = K.mesh("isle-ferry-pier"); if (m) { m.matrixAutoUpdate = false; m.updateMatrix(); ctx.root.add(m); }
    board(T, ctx, sx - sw / 2 - 0.02, Y + 1.45, sz);
  }
  // what goes from here, and when: the same every day, so it is painted on
  function board(T, ctx, x, y, z) {
    let id = null; for (const k in ST.stops) if (Math.hypot(ST.stops[k].I.x - T.plan.cx, ST.stops[k].I.z - T.plan.cz) < 5) id = k; if (!id || typeof document === "undefined") return;
    const rows = []; for (const b of ST.boats) if (b.kind === "ferry") b.line.legs.forEach(function (l, i) { if (l.a.id !== id) return; const L = b.line.legs, on = L[(i + 1) % L.length].b, to = l.b.name + (L.length > 2 && on.id !== id ? " and " + on.name : ""); let r = rows.find(function (q) { return q.to === to; }); if (!r) rows.push(r = { to: to, t: [] }); for (let n = 0; n < DAY / b.period; n++) r.t.push(mod(b.from + l.go + n * b.period, DAY)); });
    if (!rows.length) return; rows.forEach(function (r) { r.t.sort(function (a, b) { return hour(a) - hour(b); }); }); rows.sort(function (a, b) { return hour(a.t[0]) - hour(b.t[0]); });
    const c = document.createElement("canvas"); c.width = 640; c.height = 384; const k = c.getContext && c.getContext("2d"); if (!k) return;
    k.fillStyle = "#14304c"; k.fillRect(0, 0, 640, 384); k.fillStyle = "#ece5d2"; k.fillRect(14, 88, 612, 282); k.font = "bold 50px Georgia, serif"; k.textBaseline = "middle"; k.textAlign = "left"; k.fillText("FERRY", 24, 48); k.font = "28px Georgia, serif"; k.textAlign = "right"; k.fillText("from " + ST.stops[id].name, 616, 50);
    const h = Math.min(74, 268 / rows.length); rows.forEach(function (r, i) { const yy = 100 + h * (i + 0.5); k.fillStyle = "#1b2a38"; k.textAlign = "left"; k.font = "bold " + (r.to.length > 20 ? 25 : 31) + "px Georgia, serif"; k.fillText(r.to, 28, yy); k.textAlign = "right"; k.font = "27px Georgia, serif"; k.fillText(r.t.map(text).join("   "), 612, yy); if (i) { k.fillStyle = "rgba(20,48,76,.35)"; k.fillRect(26, 100 + h * i, 588, 2); } });
    const t = new THREE.CanvasTexture(c), m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.14), new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide })); m.material.name = "isle-timetable"; m.name = "isle-timetable"; m.position.set(x, y, z); m.rotation.y = -PI / 2; ctx.root.add(m);
    const K = CBZ.isleKit(), KT = CBZ.islandLandmarks.kit; K.box(x + 0.05, y, z, 0.06, 1.24, 2.0, NAVY); const f = K.mesh("isle-timetable-frame"); if (f) ctx.root.add(f); KT.solidBox(x - 0.03, x + 0.1, z - 1, z + 1, y - 0.7, y + 0.65);
  }
  function pierFar(T) { const Q = T.plan && T.plan.harbour && T.plan.harbour.quay; if (!Q) return []; const b = function (x0, x1, z0, z1, y0, y1, c, r) { return { x0: x0, x1: x1, z0: z0, z1: z1, y0: y0, y1: y1, wall: c, roof: r }; }; return [b(Q.x0 - 46, Q.x0, Q.z1 - 5, Q.z1, -0.4, Q.top, PILE, PLANK), b(Q.x0 - 19, Q.x0 - 10, Q.z1 - 5, Q.z1 - 2.2, Q.top, Q.top + 3, NAVY, ROOF)]; }

  /* ======================================================================
     THE HULLS. Real ones (city/vehicles.js records, world/water_hulls.js
     bodies): they ride the swell, throw a wake, have decks you walk on and a
     wheel somebody stands at. Far off the same record is drawn coarse
     (city/far_boats.js). Order 38.4: before the swell seats them (38.5).
  ====================================================================== */
  const FREIGHTER = { name: "Coastal Freighter", value: 4e6, rarity: 1, color: 0x8e2b22, s: 1, body: "boat", detailStyle: "freighter", designStyle: "freighter", marine: true, loa: 140, beam: 22 };
  const NEAR = 420, UPPER = function () { return CBZ.ferryUpper || 3.62; };
  function make(b) {
    const m = b.kind === "ferry" ? CBZ.ferryModel : FREIGHTER, q = b.q; if (!m || !CBZ.cityMakeCar) return null;
    const c = safe(function () { return CBZ.cityMakeCar(q.x, q.z, q.h, false, m, 0); }, null); if (!c || !c.pos) return null;
    c.ai = false; c.v = 0; c.baseV = 0; c.road = null; c._route = b; c._persist = true; c._world = MODE; b.car = c; b.men = []; b.pax = []; b.full = false;
    if (c.group) { ST.root.add(c.group); c.group.position.y = SEA + 0.02; } return c;
  }
  /* ---- WHO IS ON BOARD -------------------------------------------------------
     Two men run her: one at the wheel, the mate at the gate. The rest are
     going over. At a pier whoever has arrived gets up, comes down the stair
     if he sat upstairs, over the gangway and away into the town; whoever was
     waiting on the bench walks on and takes a seat that is free. A walk is a
     list of points, on the boat's own deck or on the pier's, and he is held
     to whichever he is standing on, so the swell moves him with it.
  ------------------------------------------------------------------------------ */
  const MAINY = function () { return CBZ.ferryMain || 1; };
  let HELM = null, SEAT = null;
  function berths() {
    if (HELM) return; const U = UPPER(), M = MAINY(), gate = [[4.4, 0, M]];
    HELM = { freighter: [{ x: 0, y: 26.4, z: -48, pose: "stand", state: "idle" }], ferry: [{ x: 0, y: U, z: 5.1, pose: "stand", state: "idle" }, { x: 3.7, y: M, z: 2.9, yaw: 1.2, pose: "stand", state: "idle" }] };
    const stair = [[2.4, -12.0, U], [2.4, -16.0, M], [1.1, -16.4, M], [1.2, -11.6, M], [1.8, -10.6, M], [1.85, -3.0, M]];
    // a seat, and the way from it to the gate: down the aisles, between the benches, round the casing
    SEAT = [
      { x: -2.9, y: M + 0.48, z: -9.2, yaw: 1.57, way: [[-1.85, -9.2, M], [-1.8, -3.6, M], [2.0, -0.4, M]].concat(gate) },
      { x: 2.9, y: M + 0.48, z: -6.4, yaw: -1.57, way: [[1.85, -6.4, M], [1.85, -3.0, M]].concat(gate) },
      { x: 0.8, y: U + 0.48, z: -1.6, yaw: 0, way: [[0.8, -1.05, U], [2.15, -1.05, U], [2.2, -4.0, U], [1.7, -5.8, U], [1.7, -11.3, U]].concat(stair, gate) },
      { x: -2.9, y: M + 0.48, z: 5.2, yaw: 1.57, way: [[-1.9, 5.2, M], [-1.6, 2.2, M], [2.0, 0.3, M]].concat(gate) },
      { x: -0.9, y: U + 0.48, z: -3.4, yaw: 0, way: [[-0.9, -2.85, U], [2.15, -2.85, U], [2.2, -4.0, U], [1.7, -5.8, U], [1.7, -11.3, U]].concat(stair, gate) },
    ];
    for (const s of SEAT) { let L = 0, a = [s.x, s.z, s.y]; for (const p of s.way) { L += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]); a = p; } s.len = L; }
  }
  // on the pier, from its own middle (the berth's x, the planks' south edge)
  const LAND = [[0, 0.27, 0.27], [0, -2.3, 0.65], [0, -3.25, 0.65], [2.6, -3.0, 0.65], [5.2, -1.65, 0.65]], BENCH = [-2, -0.7, 1.9].map(function (d) { return { x: 10.1 + d, y: 1.13, z: -4.18, yaw: 0 }; });
  const walks = [], ashore = [];
  function leaveMan(m) { if (!m || m.dead) return; if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(m); }); }
  function hire(x, z, src, rider) {
    const m = safe(function () { return CBZ.cityPostNpc(x, z, { src: "isles:" + src, parent: ST.root, kind: "civilian", archetype: rider ? "resident" : "laborer", job: rider ? "traveler" : "sailor", controlled: true, allowVisibleSpawn: true, wealth: 0.3, aggr: 0.1 }); }, null);
    // (this sea's own: no island's upkeep takes them away, a blow reaches them)
    if (m) { m._isleRoot = ST.root; m._islandPost = true; } return m;
  }
  const hold = function (m, parent, a) { return safe(function () { return CBZ.npcLife.attach(m, parent, a); }, false); };
  const sit = function (s) { return { x: s.x, y: s.y, z: s.z, yaw: s.yaw || 0, state: "sit" }; };
  const gone = function (m) { return !m || m.dead || !m._npcAttached; };
  function frameOf(s) { if (!s.frame) { s.frame = new THREE.Group(); s.frame.name = "isles-pier-people"; s.frame.position.set(s.x, 0, s.z1); ST.root.add(s.frame); } return s.frame; }
  function clearShip(b) { b.men.forEach(leaveMan); b.men.length = 0; b.pax.forEach(leaveMan); b.pax = []; b.full = false; for (let i = walks.length - 1; i >= 0; i--) if (walks[i].b === b) { leaveMan(walks[i].m); walks.splice(i, 1); } }
  function crew(b, d) {
    berths(); const c = b.car, big = b.kind === "freighter", near = big ? 170 : 125, H = HELM[b.kind], N = PHONE ? 2 : SEAT.length;
    if (d > near + 90 || !c || c._deferred || c._shed) { if (b.men.length || b.pax.length) clearShip(b); return; }
    if (d > near || !c.group || !CBZ.cityPostNpc || !CBZ.npcLife) return; for (let i = 0; i < b.pax.length; i++) if (gone(b.pax[i])) b.pax[i] = null;
    if (!big) call(b, now());
    if (b.men.length < H.length || (!big && !b.full)) {
      if (d < 70 && !busy && !unseen(c.pos.x, c.pos.z)) return;
      // (behind the dark of a wait they are all in their places at once)
      do {
        if (b.men.length < H.length) { const m = hire(c.pos.x, c.pos.z, b.id, false); if (!m) return; b.men.push(m); hold(m, c.group, H[b.men.length - 1]); }
        else if (!big && !b.full) { const k = b.pax.length; if (k >= N) { b.full = true; break; } if (Math.random() < 0.72) { const m = hire(c.pos.x, c.pos.z, b.id, true); if (!m) return; b.pax.push(m); hold(m, c.group, sit(SEAT[k])); } else b.pax.push(null); }
        else break;
      } while (busy);
    }
  }
  // she has come alongside: who gets off, and who has been waiting to get on
  function call(b, S) {
    const q = b.q, s = q.stop && ST.stops[q.stop]; if (!q.lies || !s || s.I.state !== "near") return; const key = q.stop + Math.round((S + q.wait) / 30);
    if (b.called !== key) { b.called = key; b.calledAt = S; let n = 0; for (let k = 0; k < b.pax.length; k++) if (b.pax[k] && Math.random() < 0.66 && q.wait > SEAT[k].len / 1.2 + 30) { walks.push({ m: b.pax[k], b: b, s: s, f: 0, i: 0, wait: 1.5 + 1.7 * n++, v: 1.2 + 0.4 * Math.random(), pts: SEAT[k].way.map(function (p) { return [0, p[0], p[1], p[2]]; }).concat(LAND.map(function (p) { return [1, p[0], p[1], p[2]]; }), [[1, s.x1 - s.x + 1.5, -1.7, 0.65], [1, s.x1 - s.x + 7, -2.6, 0.65]]), to: "town", k: k, clear: SEAT[k].way.length + 3 }); b.pax[k] = null; } }
    if (!s.pax || S - b.calledAt < 9 || walks.some(function (w) { return w.b === b && w.to === "town" && !(w.f === 1 && w.i >= w.clear); })) return;
    for (let i = 0; i < s.pax.length; i++) {
      const m = s.pax[i]; if (gone(m)) { s.pax[i] = null; continue; } if (m._npcAttached.anchor.state !== "sit") continue;
      for (let k = 0; k < (PHONE ? 2 : SEAT.length); k++) {
        if (b.pax[k] || walks.some(function (w) { return w.b === b && w.to === k; }) || q.wait < (SEAT[k].len + 14) / 1.2 + 8) continue;
        const B = BENCH[i]; walks.push({ m: m, b: b, s: s, f: 1, i: 0, wait: 0.4 + 1.9 * i, v: 1.2 + 0.4 * Math.random(), pts: [[1, B.x, -3.45, 0.65], [1, B.x - 0.6, -1.7, 0.65]].concat(LAND.slice().reverse().map(function (p) { return [1, p[0], p[1], p[2]]; }), SEAT[k].way.slice().reverse().map(function (p) { return [0, p[0], p[1], p[2]]; })), to: k }); s.pax[i] = null; break;
      }
    }
  }
  // the bench: people come down to it before a sailing, not all day
  function benches(S, p) {
    for (const s of ST.piers) {
      const d = Math.hypot(p.x - s.x - 8, p.z - s.z1); if (!s.pax) s.pax = [];
      if (d > 330 || s.I.state !== "near") { if (s.pax.length) { s.pax.forEach(leaveMan); s.pax.length = 0; } s.due = null; continue; }
      if (d > 250 || !CBZ.cityPostNpc || !CBZ.npcLife) continue; const q = comes(s); if (!q || q.go - S > 330 || q.go - S < 45) continue; if (s.due !== q.go) { s.due = q.go; s.want = 1 + Math.floor(CBZ.hash01(Math.floor(q.go), s.x, 0xb7) * (PHONE ? 2 : 3)); s.got = 0; }
      if (s.got >= s.want || (d < 60 && !busy && !unseen(s.x + 10, s.z1 - 4))) continue; let i = 0; while (i < BENCH.length && !gone(s.pax[i])) i++; if (i >= BENCH.length) continue;
      const m = hire(s.x + BENCH[i].x, s.z1 + BENCH[i].z, "pier:" + s.id, true); if (!m) continue; s.got++; s.pax[i] = m; hold(m, frameOf(s), sit(BENCH[i]));
    }
    for (let i = ashore.length - 1; i >= 0; i--) { const m = ashore[i]; if (!m || m.dead || !m.pos || (Math.hypot(m.pos.x - p.x, m.pos.z - p.z) > 45 && unseen(m.pos.x, m.pos.z))) { leaveMan(m); ashore.splice(i, 1); } }
  }
  function walkers(dt) {
    for (let n = walks.length - 1; n >= 0; n--) {
      const w = walks[n], m = w.m, c = w.b.car; if (gone(m) || !c || !c.group) { if (m && !m.dead) ashore.push(m); walks.splice(n, 1); continue; }
      if ((w.wait -= dt) > 0) continue; let a = m._npcAttached.anchor;
      // she is leaving: whoever has not got off sits down again, whoever has not got on stays
      if (!w.b.q.lies || (w.b.q.wait < 6 && w.f === 1 && w.to !== "town")) { if (w.f === 0 && w.to === "town") { const k = !w.b.pax[w.k] ? w.k : SEAT.findIndex(function (s, j) { return !w.b.pax[j]; }); if (k >= 0) { w.to = k; w.pts = w.pts.slice(0, w.i).reverse().filter(function (p) { return p[0] === 0; }); w.i = 0; } } else if (w.f === 1 && w.to !== "town") { walks.splice(n, 1); const i = [0, 1, 2].find(function (j) { return gone(w.s.pax[j]); }); if (i == null) leaveMan(m); else { w.s.pax[i] = m; hold(m, frameOf(w.s), sit(BENCH[i])); } continue; } }
      let left = w.v * dt; a.pose = "stand"; a.state = "walk"; a.walkSpeed = w.v;
      while (left > 0 && w.i < w.pts.length) {
        const p = w.pts[w.i];
        if (p[0] !== w.f) {
          // over the sill: from the boat's deck to the pier's planks, or back
          const G = c.group, F = frameOf(w.s), o = { yaw: 0, pose: "stand", state: "walk", walkSpeed: w.v }; if (p[0] === 1) { outside(c, a.x, a.z, _w); o.x = _w[0] - F.position.x; o.z = _w[1] - F.position.z; o.y = a.y + G.position.y; o.yaw = a.yaw + c.heading; } else { inside(c, a.x + F.position.x, a.z + F.position.z, _w); o.x = _w[0]; o.z = _w[1]; o.y = a.y - G.position.y; o.yaw = a.yaw - c.heading; }
          w.f = p[0]; if (!hold(m, w.f ? F : G, o)) break; a = m._npcAttached.anchor;
        }
        const dx = p[1] - a.x, dz = p[2] - a.z, h = Math.hypot(dx, dz), go = Math.min(left, h); if (h > 0.02) { a.x += dx / h * go; a.z += dz / h * go; const t = Math.atan2(dx, dz); a.yaw += wrap(t - a.yaw) * Math.min(1, dt * 7); } a.y += (p[3] - a.y) * (h > 0.02 ? Math.min(1, Math.max(go / h, w.i === 0 ? dt * 5 : 0)) : 1); left -= Math.max(go, 1e-4); if (h - go < 0.03) w.i++; else break;
      }
      if (w.i < w.pts.length) continue; walks.splice(n, 1);
      if (w.to !== "town") { if (w.b.pax[w.to]) { leaveMan(m); continue; } while (w.b.pax.length < w.to) w.b.pax.push(null); w.b.pax[w.to] = m; hold(m, c.group, sit(SEAT[w.to])); continue; }
      // ashore, and one of the town's people from here on
      const A = w.s.I.arena; safe(function () { CBZ.npcLife.detach(m, { parent: A && A.root || ST.root, state: "walk" }); }); m.controlled = false; if (A && A.root) { m._isleRoot = A.root; m._islandPost = null; } ashore.push(m);
    }
  }
  // behind the dark: nobody is half way anywhere when it lifts
  function settle() { for (const w of walks.splice(0)) leaveMan(w.m); for (const b of ST.boats) { b.full = false; b.pax.forEach(leaveMan); b.pax = []; } for (const s of ST.piers) { (s.pax || []).forEach(leaveMan); s.pax = []; s.due = null; } }
  // somebody took her: she goes with whoever has her, and a day later the line has another
  function taken(b, S) {
    const c = b.car; b.lost = S + DAY; b.car = null; if (c) { c._route = null; c._persist = false; ST.loose.push(c); } for (let i = walks.length - 1; i >= 0; i--) if (walks[i].b === b) { b.pax.push(walks[i].m); walks.splice(i, 1); }
    for (const m of b.men.concat(b.pax)) if (m && !m.dead && m._npcAttached) { safe(function () { CBZ.npcLife.detach(m, { parent: ST.root, state: "flee" }); m.controlled = false; }); ashore.push(m); } b.men = []; b.pax = []; if (ride && ride.b === b) ride = null;
  }

  /* ---- ON BOARD ------------------------------------------------------------ */
  const FARE = 8; let ride = null;
  const inside = function (c, x, z, o) { const dx = x - c.pos.x, dz = z - c.pos.z, s = Math.sin(c.heading), k = Math.cos(c.heading); o[0] = dx * k - dz * s; o[1] = dx * s + dz * k; return o; }, _uv = [0, 0];
  const outside = function (c, u, v, o) { const s = Math.sin(c.heading), k = Math.cos(c.heading); o[0] = c.pos.x + u * k + v * s; o[1] = c.pos.z - u * s + v * k; return o; };
  function aboard(S) {
    const P = CBZ.player, p = P.pos; if (P.dead || P.driving) { ride = null; return; }
    for (const b of ST.boats) {
      const c = b.car; if (b.kind !== "ferry" || !c || Math.abs(p.x - c.pos.x) > 20 || Math.abs(p.z - c.pos.z) > 20) continue; inside(c, p.x, p.z, _uv); if (Math.abs(_uv[0]) > 4.95 || Math.abs(_uv[1]) > 17 || p.y < c.group.position.y + 0.55) continue;
      if (!ride || ride.b !== b) ride = { b: b, paid: false, moved: false }; ride.u = _uv[0]; ride.v = _uv[1]; ride.y = p.y; return;
    }
    if (!ride) return; const r = ride; ride = null;
    // ashore at the far end without paying: the mate saw you go
    if (r.moved && r.b.q.lies && !r.paid && pierAt(p.x, p.z) && CBZ.cityAddStars) CBZ.cityAddStars(1, "Fare dodging");
  }
  let busy = false;
  function veil(then) {
    const el = typeof document !== "undefined" && document.getElementById("fade"); busy = true; if (!el) { then(); settle(); busy = false; return; }
    const was = el.style.transition; el.style.transition = "opacity .6s"; el.style.opacity = "1";
    setTimeout(function () { try { if (live()) { then(); settle(); } } finally { setTimeout(function () { el.style.opacity = "0"; setTimeout(function () { el.style.transition = was; busy = false; }, 650); }, 700); } }, 650);
  }
  function skip(sec) { if (sec > 0 && CBZ.advanceClock) { CBZ.advanceClock(sec / DAY); const P = CBZ.player; if (P && CBZ.SURV && P.stamina != null) P.stamina = Math.min(CBZ.SURV.staminaMax || 100, P.stamina + sec * 0.4); } }
  // (you wake with the island up ahead, not on its doorstep: it has two and a half kilometres to be built in)
  const HEAD = 175, calm = function () { return !busy && !((CBZ.game.wanted | 0) > 0); };
  function rest() { if (!ride || busy || ride.b.q.lies || ride.b.q.left < HEAD + 60) return false; veil(function () { if (ride) skip(ride.b.q.left - HEAD); }); return true; }
  function pierAt(x, z) { for (const k in ST.stops) { const s = ST.stops[k]; if (x > s.x0 - 1 && x < s.x1 + 2 && z > s.z0 - 1 && z < s.z1 + 1) return s; } return null; }
  function comes(s) { const S = now(); if (s.cq !== undefined && S >= s.ct && S < s.ct + 0.5) return s.cq; s.ct = S; s.cq = null; for (const q of next(s.id, S)) if (q.b.lost < S) { s.cq = q; break; } return s.cq; }
  function wait(s) { const q = s && comes(s); if (!q || busy || q.in - now() < 25) return false; veil(function () { const r = comes(s); if (r) skip(r.in - now() - 14); }); return true; }
  const tok = { x: 0, z: 0, s: null }; let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "isle-ferry", islands: true, kind: "isle-ferry", thumb: "last", near: 16, radius: 16, prio: 12, driving: false,
      find: function () { if (!live()) return null; const P = CBZ.player, p = P && P.pos; if (!p || P.dead || P.driving) return null; tok.s = ride ? null : p.y > 0.2 ? pierAt(p.x, p.z) : null; if (!ride && !tok.s) return null; tok.x = p.x; tok.z = p.z; return tok; },
      options: [
        { id: "isle-ferry-pay", slot: "e", thumb: true, label: function () { return "Pay $" + FARE; }, canShow: function () { return !!ride && !ride.paid && (CBZ.game.cash || 0) >= FARE; }, onSelect: function () { if (!ride || ride.paid) return; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(-FARE); else CBZ.game.cash -= FARE; ride.paid = true; if (CBZ.sfx) CBZ.sfx("coin"); } },
        { id: "isle-ferry-rest", slot: "q", thumb: true, label: function () { return "Rest"; }, canShow: function () { return !!ride && calm() && !ride.b.q.lies && ride.b.q.left > HEAD + 60; }, onSelect: function () { rest(); } },
        { id: "isle-ferry-wait", slot: "e", thumb: true, label: function () { const q = tok.s && comes(tok.s); return q ? "Wait for the " + text(q.go) + " ferry to " + q.to.name : "Wait"; }, canShow: function () { if (ride || !tok.s || !calm()) return false; const q = comes(tok.s); return !!q && q.in - now() > 25; }, onSelect: function () { wait(tok.s); } },
      ] });
  }

  /* ---- A SHIP'S VOICE -------------------------------------------------------- */
  // `f` the note, `n` blasts of `len` seconds: heard when it has come across the water
  function blast(x, z, o) {
    const A = CBZ.getAudioCtx && CBZ.getAudioCtx(), P = CBZ.player && CBZ.player.pos; if (!A || !P || !CBZ.audioSfxBus) return; const d = Math.hypot(x - P.x, z - P.z), v = (o.vol || 0.5) * Math.min(1, 240 / (d + 40)); if (d > 5200 || v < 0.012) return;
    const out = CBZ.audioSfxBus(x, z); if (!out) return; const F = A.createBiquadFilter(); F.type = "lowpass"; F.frequency.value = 260 + 1500 * Math.exp(-d / 900); F.Q.value = 0.6; F.connect(out);
    let t = A.currentTime + d / 340 + 0.02; const gap = o.gap || 0.8;
    for (let i = 0; i < (o.n || 1); i++) {
      const G = A.createGain(); G.gain.setValueAtTime(0.0001, t); G.gain.exponentialRampToValueAtTime(v, t + 0.12); G.gain.setValueAtTime(v, t + o.len); G.gain.exponentialRampToValueAtTime(0.0001, t + o.len + 0.35 + d / 6000); G.connect(F);
      for (const p of [[1, 0.5], [1.26, 0.34], [2.01, 0.16]]) { const w = A.createOscillator(), a = A.createGain(); w.type = "sawtooth"; w.frequency.setValueAtTime(o.f * p[0] * 0.965, t); w.frequency.linearRampToValueAtTime(o.f * p[0], t + 0.14); a.gain.value = p[1]; w.connect(a); a.connect(G); w.start(t); w.stop(t + o.len + 0.8 + d / 6000); }
      t += o.len + gap;
    }
    const wait = (t - A.currentTime + 2) * 1000; setTimeout(function () { try { F.disconnect(); } catch (e) {} }, wait);
  }
  const NOTE = { ferry: 178, freighter: 74 };
  function signal(b, S, dt) {
    // leaving: one long before she goes, three short as her engines go astern
    b.horn -= dt; const q = b.q, big = b.kind === "freighter";
    if (!big) {
      const key = q.lies && q.wait < 14 ? "long" + q.leg : q.back && q.v < -0.2 ? "astern" + q.leg : null; if (key && b.told !== key) { b.told = key; blast(q.x, q.z, { f: NOTE.ferry, n: key[0] === "l" ? 1 : 3, len: key[0] === "l" ? 3.6 : 0.7, vol: 0.42 }); }
    }
    // in thick weather every ship under way says where she is, every two minutes
    if (b.horn <= 0 && !q.lies && murk() > 0.5) { b.horn = 95 + 40 * Math.random(); blast(q.x, q.z, { f: NOTE[b.kind], n: 1, len: big ? 5 : 4, vol: 0.5 }); }
  }
  /* HER ENGINES. One voice, for whichever ship is nearest: slow diesels you feel
     before you see her, that labor when she gathers way and shudder when she
     goes astern, over the wash of the screws. */
  let hum = null, humT = 0;
  function hush() { if (!hum) return; const h = hum, A = CBZ.getAudioCtx && CBZ.getAudioCtx(); hum = null; if (!A) return; h.g.gain.setTargetAtTime(0, A.currentTime, 0.25); setTimeout(function () { try { h.on.forEach(function (o) { o.stop(); }); h.g.disconnect(); } catch (e) {} }, 1400); }
  function engines(dt) {
    if ((humT -= dt) > 0) return; humT = 0.12; const A = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioLoopBus && CBZ.audioLoopBus(), p = CBZ.player.pos; if (!A || !bus) return;
    let b = null, bd = 420; for (const q of ST.boats) { if (!q.car) continue; const v = -q.L * 0.27, dx = q.q.x + Math.sin(q.q.h) * v - p.x, dz = q.q.z + Math.cos(q.q.h) * v - p.z, d = Math.hypot(dx, dz) / (q.kind === "freighter" ? 2.2 : 1); if (d < bd) { bd = d; b = q; } } if (!b) { hush(); return; }
    if (!hum) {
      const g0 = A.createGain(), F = A.createBiquadFilter(), T = A.createGain(), t = A.currentTime; g0.gain.value = 0; F.type = "lowpass"; F.frequency.value = 220; F.Q.value = 0.8; T.gain.value = 0.6; T.connect(F); F.connect(g0); g0.connect(bus); const on = [], osc = function (type, f, k) { const o = A.createOscillator(), G = A.createGain(); o.type = type; o.frequency.value = f; G.gain.value = k; o.connect(G); G.connect(T); o.start(t); on.push(o); return o; };
      const a = osc("sawtooth", 30, 0.5), c = osc("sawtooth", 45.4, 0.26), beat = A.createOscillator(), B = A.createGain(); beat.frequency.value = 7.5; B.gain.value = 0.32; beat.connect(B); B.connect(T.gain); beat.start(t); on.push(beat);
      const buf = A.createBuffer(1, A.sampleRate * 2, A.sampleRate), D = buf.getChannelData(0); let l = 0; for (let i = 0; i < D.length; i++) { l = l * 0.86 + (Math.random() * 2 - 1) * 0.14; D[i] = l; } const n = A.createBufferSource(), W = A.createGain(), H = A.createBiquadFilter(); n.buffer = buf; n.loop = true; H.type = "bandpass"; H.frequency.value = 420; H.Q.value = 0.5; W.gain.value = 0; n.connect(H); H.connect(W); W.connect(g0); n.start(t); on.push(n);
      hum = { g: g0, F: F, a: a, c: c, beat: beat, W: W, on: on, load: 0, v: b.q.v };
    }
    const q = b.q, big = b.kind === "freighter", acc = (Math.abs(q.v) - Math.abs(hum.v)) / 0.12; hum.v = q.v; hum.load += ((q.back ? 0.75 : q.lies ? 0 : Math.min(1, Math.abs(q.v) / (big ? 8 : 18) * 0.6 + Math.max(0, Math.min(0.5, acc * 1.6)))) - hum.load) * 0.12;
    const t = A.currentTime, k = hum.load, f = (big ? 15 : 24) * (1 + 0.9 * k), on = ride && ride.b === b, near = 1 / (1 + Math.pow(bd / (big ? 60 : 34), 1.6)); hum.a.frequency.setTargetAtTime(f, t, 0.3); hum.c.frequency.setTargetAtTime(f * 1.503, t, 0.3); hum.beat.frequency.setTargetAtTime(f / 4, t, 0.3);
    hum.F.frequency.setTargetAtTime((on && ride.y < b.car.group.position.y + 3 ? 170 : 240) + 260 * k, t, 0.3); hum.W.gain.setTargetAtTime(Math.min(1, Math.abs(q.v) / 9) * (q.back ? 1.5 : 1) * 0.5, t, 0.4); hum.g.gain.setTargetAtTime(0.20 * near * (0.55 + 0.6 * k), t, 0.2);
  }
  CBZ.onAlways(38.95, function () { if (hum && (!live() || CBZ.game.state !== "playing")) hush(); });

  /* GIVING WAY. Somebody small ahead of her (you): she says what she is
     doing, then does it, as fast as a ship her size can. A ferry in her own
     fairway only says it. */
  function mind(b, dt) {
    const P = CBZ.player, p = P && P.pos, q = b.q; if (!p || q.lies || q.v < 1) { b.sv = 0; return; }
    const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz), big = b.kind === "freighter"; let want = 0;
    if (d < 620 && p.y < 3 && !(ride && ride.b === b)) {
      const s = Math.sin(q.h), k = Math.cos(q.h), fwd = dx * s + dz * k, right = -dx * k + dz * s, wide = b.B / 2 + 34;
      if (fwd > 0 && fwd < q.v * 62 + b.L / 2 && Math.abs(right) < wide) {
        want = right > 16 ? -72 : 72; const close = fwd < q.v * 15 + b.L / 2, key = close ? "danger" : "turn" + want; b.warn = (b.warn || 0) - dt;
        if (b.said !== key || (close && b.warn <= 0)) { b.said = key; b.warn = 9; blast(q.x, q.z, { f: NOTE[b.kind], n: close ? 5 : want > 0 ? 1 : 2, len: close ? 0.55 : 1.1, gap: close ? 0.35 : 0.7, vol: 0.6 }); }
      } else if (b.side && fwd > -b.L && fwd < 700) want = b.want || 0;
    }
    if (!want) b.said = null; if (!big) return; b.want = want;
    const v = Math.max(-1.5, Math.min(1.5, (want - b.side) * 0.12)); b.sv += (v - b.sv) * Math.min(1, dt * 0.22); b.side += b.sv * dt; if (!want && Math.abs(b.side) < 0.05 && Math.abs(b.sv) < 0.02) b.side = b.sv = 0;
  }

  let madeT = 0, slowT = 0; const _w = [0, 0];
  CBZ.onUpdate(38.4, function (dt) {
    if (!live() || !ST.root) return; const P = CBZ.player, p = P && P.pos; if (!p) return; dt = Math.min(0.1, dt || 0); const S = now(); madeT -= dt; slowT -= dt; const beat = slowT <= 0, cars = beat ? new Set(CBZ.cityCars || []) : null; if (beat) { slowT = 0.5; wire(); }
    for (const b of ST.boats) {
      if (b.lost > S) continue; const q = at(b, S, b.q); mind(b, dt);
      if (b.side) { const s = Math.sin(q.h), k = Math.cos(q.h); q.x -= k * b.side; q.z += s * b.side; q.h -= Math.atan2(b.sv, Math.max(2, q.v)); }
      let c = b.car; const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (c && (c.dead || c.player || c.stolen)) { taken(b, S); continue; } if (c && beat && !cars.has(c)) { b.car = c = null; b.men.length = 0; b.pax = []; }
      if (!c) { if (madeT > 0 || (b.seen && d < 600 && !unseen(q.x, q.z))) continue; madeT = 0.35; c = make(b); if (!c) continue; b.seen = true; }
      const jump = Math.hypot(q.x - c.pos.x, q.z - c.pos.z) > 25, mine = ride && ride.b === b;
      c.pos.x = q.x; c.pos.z = q.z; c.heading = q.h; c.vx = Math.sin(q.h) * q.v; c.vz = Math.cos(q.h) * q.v; c.v = d < NEAR ? q.v : 0; const G = c.group;
      if (G) { if (G.parent !== ST.root) ST.root.add(G); G.position.x = q.x; G.position.z = q.z; if (d >= NEAR) { G.position.y = SEA + 0.02; G.rotation.set(0, q.h, 0, "YXZ"); } }
      if (mine) { if (!q.lies) ride.moved = true; if (jump) { outside(c, ride.u, ride.v, _w); p.x = _w[0]; p.z = _w[1]; const PC = CBZ.playerChar; if (PC && PC.group) { PC.group.position.x = p.x; PC.group.position.z = p.z; } } }
      if (d < NEAR && Math.abs(q.v) > 0.6 && CBZ.waterWakeFor) safe(function () { CBZ.waterWakeFor(c, dt); });
      signal(b, S, dt); if (beat) crew(b, d);
    }
    walkers(dt); if (beat) benches(S, p); aboard(S);
  });

  /* ---- THE BAR ACROSS THE GANGWAY: down until she lies there ------------------- */
  let gates = null; const _m4 = new THREE.Matrix4(), _p3 = new THREE.Vector3(), _q4 = new THREE.Quaternion(), _s3 = new THREE.Vector3(1, 1, 1), _e3 = new THREE.Euler();
  function gateTick(dt, S) {
    const L = ST.piers; if (!L.length) return;
    if (!gates) { const K = CBZ.isleKit(); for (let i = 0; i < 6; i++) K.box(-0.22 - i * 0.43, 0, 0, 0.43, 0.09, 0.07, i & 1 ? WHITE : [0.46, 0.05, 0.035]); gates = new THREE.InstancedMesh(K.geometry(), CBZ.isleSolid, L.length); gates.name = "isles-gates"; gates.frustumCulled = false; ST.root.add(gates); }
    const p = CBZ.player.pos; let any = false;
    for (let i = 0; i < L.length; i++) {
      const s = L[i]; let here = false; for (const b of ST.boats) if (b.kind === "ferry" && b.lost < S && b.q.stop === s.id && b.q.wait > 5) here = true;
      const d = Math.hypot(p.x - s.x, p.z - s.z), near = d < 260 && s.I.state === "near", was = s.gate; s.gate = s.gate == null ? (here ? 1 : 0) : s.gate + Math.max(-dt / 1.6, Math.min(dt / 1.6, (here ? 1 : 0) - s.gate)); if (d < 60 && was != null && was !== s.gate && (was === 0 || was === 1) && CBZ.sfxAt) CBZ.sfxAt("door", s.x, s.z1 - 2.3, { volume: 0.35 });
      const shut = near && s.gate < 0.5; if (shut && !s.bar) { s.bar = { minX: s.x - 1.3, maxX: s.x + 1.3, minZ: s.z1 - 2.42, maxZ: s.z1 - 2.26, y0: s.top, y1: s.top + 1.05, ref: null }; CBZ.colliderAddMany([s.bar]); } else if (!shut && s.bar) { CBZ.colliderRemoveMany([s.bar]); s.bar = null; }
      const k = near ? 1 : 0; _q4.setFromEuler(_e3.set(0, 0, -1.42 * ss(0, 1, s.gate))); gates.setMatrixAt(i, _m4.compose(_p3.set(s.x + 1.32, s.top + 0.98, s.z1 - 2.34), _q4, _s3.setScalar(k || 0.0001))); if (k) any = true;
    }
    _s3.setScalar(1); gates.visible = any; gates.instanceMatrix.needsUpdate = true;
  }

  /* ======================================================================
     THE SMALL CRAFT round the island in force. world/sea_craft.js builds
     them, crews them and gives each its helm; what is said here is who works
     off which island, and what they do about the traffic and the weather.
  ====================================================================== */
  // [hulls by preference, how many, from the shore, to, hands, job, open boat]
  const FLEETS = {
    "port-royal": [[["skiff", "dinghy"], 2, 70, 210, 2, "fish", 1], [["trawler", "cruiser"], 1, 380, 620, 2, "troll"], [["sloop"], 2, 190, 520, 2, "sail"], [["dinghy"], 1, 60, 200, 2, "transit", 1], [["diveboat", "console"], 1, 120, 260, 3, "dive"], [["yacht"], 1, 260, 360, 3, "moor"], [["kayak"], 1, 24, 80, 1, "paddle", 1]],
    "highgate": [[["yacht46", "yacht"], 1, 320, 460, 2, "moor"], [["yacht"], 1, 260, 360, 3, "moor"], [["sloop"], 2, 190, 560, 2, "sail"], [["jetski"], 2, 40, 140, 1, "carve"], [["sportfish", "console"], 1, 260, 520, 3, "troll"], [["boat"], 2, 80, 260, 2, "transit", 1]],
    "palm-cay": [[["kayak"], 2, 24, 90, 1, "paddle", 1], [["sup", "kayak"], 1, 20, 60, 1, "paddle", 1], [["diveboat", "console"], 2, 160, 300, 3, "dive"], [["sloop"], 2, 220, 520, 2, "sail"], [["skiff", "dinghy"], 2, 110, 240, 2, "fish", 1], [["yacht"], 1, 280, 380, 3, "moor"]],
    "ironworks": [[["trawler", "cruiser"], 3, 300, 680, 2, "troll"], [["skiff", "dinghy"], 3, 70, 220, 2, "fish", 1], [["cruiser"], 1, 200, 420, 2, "transit"], [["dinghy"], 1, 60, 180, 2, "transit", 1]],
    "saint-anne": [[["skiff", "dinghy"], 4, 70, 240, 2, "fish", 1], [["trawler", "cruiser"], 1, 360, 620, 2, "troll"], [["sloop"], 2, 190, 520, 2, "sail"], [["kayak"], 1, 24, 80, 1, "paddle", 1], [["dinghy"], 2, 60, 200, 2, "transit", 1]],
  };
  function keyOf(list) { const R = CBZ.marineHulls; for (const k of list) if (R && R.spec && R.spec(k)) return k; return list[list.length - 1]; }
  // is this near where a ferry goes in and out?
  function fairway(x, z, w) { for (const L of ST.lines) if (L.legs) for (const l of L.legs) { const q = l.q; if (Math.hypot(x - l.a.x, z - l.a.z) > 1200 && Math.hypot(x - l.b.x, z - l.b.z) > 1200) continue; for (let i = 0; i < q.n; i += 2) { const dx = x - q.x[i], dz = z - q.z[i]; if (dx * dx + dz * dz < w * w) return true; } } return false; }
  function berthFor(I, row, spec, n) {
    const H = CBZ.hash01, need = Math.max((spec && spec.draft || 0.5) + 0.8, 1.7), p = CBZ.player.pos;
    for (let k = 0; k < 22; k++) { const a = H(n * 5.31 + k, I.R, 0xe1) * TAU, r = I.R + row[2] + H(n * 3.13 + k, I.R, 0xe2) * (row[3] - row[2]), x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; if (SEA - ground(x, z) < need || fairway(x, z, 80)) continue; if (Math.hypot(x - p.x, z - p.z) < 420 && !unseen(x, z)) continue; return { x: x, z: z, a: a }; }
    return null;
  }
  function clearStock() {
    const S = ST.stock; if (!S) return; ST.stock = null;
    for (const s of S.slots) { const c = s.rec; if (!c) continue; const men = c.crew.slice(); CBZ.seaCraft.despawn(c); for (const m of men) if (CBZ.dropSurvivorBot) CBZ.dropSurvivorBot(m); }
  }
  let stockT = 0, seq = 0;
  function stockTick(dt) {
    if (!CBZ.seaCraft || !CBZ.marineHulls) return; const A = CBZ.surv && CBZ.surv.arena, p = CBZ.player.pos; let I = null; for (const k in ST.stops) if (A && ST.stops[k].I.arena === A) I = ST.stops[k].I;
    const S = ST.stock; if (S && S.I !== I && (I || Math.hypot(p.x - S.I.x, p.z - S.I.z) > S.I.R + 1500)) { clearStock(); return; } if (!I && !S) return;
    if (!S) { const slots = []; for (const row of FLEETS[I.id] || FLEETS["port-royal"]) for (let i = 0; i < (PHONE ? Math.ceil(row[1] / 2) : row[1]); i++) slots.push({ row: row, key: keyOf(row[0]), rec: null, t: 0 }); if (PHONE && slots.length > 7) slots.length = 7; ST.stock = { I: I, slots: slots }; return; }
    const list = CBZ.seaCraft.list(); stockT -= dt; let put = stockT <= 0;
    for (const s of S.slots) {
      if (s.rec && (s.rec.dead || list.indexOf(s.rec) < 0)) { s.rec = null; s.t = 140; } if (s.rec) { heed(s, S.I); continue; } s.t -= dt; if (s.t > 0 || !put || !I) continue; put = false; stockT = ST.first ? 0.12 : 0.8;
      const row = s.row, spec = CBZ.marineHulls.spec(s.key), n = ++seq, q = berthFor(S.I, row, spec, n); if (!q) { s.t = 6; continue; }
      const h = CBZ.hash01(n, 7, 0xe3); s.rec = safe(function () { return CBZ.seaCraft.spawn(s.key, q.x, q.z, -q.a + (h < 0.5 ? 0 : PI) + (h - 0.5) * 0.8, { crew: row[4], job: row[5], band: { cx: S.I.x, cz: S.I.z, r0: S.I.R + row[2], r1: S.I.R + row[3], shore: S.I.R + 14 }, seed: n * 13.7 }); }, null); if (!s.rec) s.t = 10; else s.calm = 0;
    }
    if (ST.first && S.slots.every(function (s) { return s.rec || s.t > 0; })) ST.first = false;
  }
  function order(c, x, z, v, arrive) { c.anchored = false; c.holdT = 0; c.lines = false; c.mood = "calm"; c.wp = { x: x, z: z }; c.wpSpeed = v; c.wpBrake = true; c.wpArrive = arrive; c.legT = 0; c.legMax = 25 + Math.hypot(x - c.pos.x, z - c.pos.z) / Math.max(0.6, v) * 2.5; }
  // the two things that make a small boat change her mind
  function heed(s, I) {
    const c = s.rec; if (c._sinking || c._capsized || c._engulf || !c.crew.length || c.mood === "flee") return; const spec = c._hullSpec || {}, S = now(); if (s.calm > S && s.calm - S < 90) return;
    for (const b of ST.boats) {
      const q = b.q; if (!b.car || Math.abs(q.v) < 1.5) continue; const dx = c.pos.x - q.x, dz = c.pos.z - q.z; if (dx * dx + dz * dz > 122500) continue;
      const sn = Math.sin(q.h) * (q.v < 0 ? -1 : 1), k = Math.cos(q.h) * (q.v < 0 ? -1 : 1), fwd = dx * sn + dz * k, right = -dx * k + dz * sn, wide = b.B / 2 + (spec.loa || 6) / 2 + 26; if (fwd < -10 || fwd > Math.abs(q.v) * 19 + 40 || Math.abs(right) > wide) continue;
      const sd = right >= 0 ? 1 : -1, m = wide + 24 - Math.abs(right), x = c.pos.x - k * sd * m + sn * 12, z = c.pos.z + sn * sd * m + k * 12; if (SEA - ground(x, z) < (spec.draft || 0.5) + 0.7) continue;
      order(c, x, z, Math.max(2, (spec.cruiseMs || 5) * 0.8), 7); s.calm = S + 14; return;
    }
    // a squall on its way: the open boats get in under the land before it does
    const W = CBZ.islesWeather, Q = W && W.squall && W.squall(); if (!s.row[6] || !Q || Q.k < 0.3) return; const h = W.at(c.pos.x, c.pos.z); if (h.d > 1500 || !(h.a > -200)) return;     // (a: metres still ahead of it)
    const a = Math.atan2(c.pos.z - I.z, c.pos.x - I.x); for (let r = I.R + 10; r < I.R + 90; r += 8) { const x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; if (SEA - ground(x, z) < (spec.draft || 0.4) + 0.9) continue; if (Math.hypot(x - c.pos.x, z - c.pos.z) > 22) order(c, x, z, Math.max(1.6, (spec.topMs || 5) * 0.62), 6); s.calm = S + 60; return; }
  }

  /* ======================================================================
     THE BUOYS. Two shapes in two draws. Near you each one rides the swell,
     leans on its chain, and gives if you run her down.
  ====================================================================== */
  const marks = []; let cones = null, cans = null;
  function buoys() {
    marks.length = 0; const add = function (x, z, red, blink) { const y = ground(x, z); if (y > SEA - 3) return; marks.push({ x: x, z: z, red: red, blink: blink, ox: 0, oz: 0, vx: 0, vz: 0, tx: 0, tz: 0, bell: 0 }); };
    for (const k in ST.stops) { const s = ST.stops[k]; add(s.x - 118, s.z + 62, true, 4); add(s.x - 300, s.z + 40, true, 2.5); add(s.x - 205, s.z - 34, false, 3); add(s.light.x - 14, s.light.z + 34, true, 2); }
    const W = CBZ.islesWild; if (W) for (const p of W.places) if (p.id === "combs" && p.wx != null) { add(p.wx + 175, p.wz + 40, true, 1.2); add(p.wx - 60, p.wz + 178, true, 1.2); add(p.wx + 20, p.wz - 182, false, 1.2); }
    const make = function (red) {
      const K = CBZ.isleKit(), c = red ? [0.44, 0.040, 0.030] : [0.030, 0.17, 0.070], d = [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6]; K.cyl(0, -0.75, 0, 0.75, 1.0, 0.55, 14, [0.09, 0.075, 0.05]); K.cyl(0, -0.2, 0, 1.0, 1.0, 0.65, 14, c, { top: d }); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; K.beam([Math.cos(a) * 0.72, 0.45, Math.sin(a) * 0.72], [Math.cos(a) * 0.28, 2.75, Math.sin(a) * 0.28], 0.07, 0.07, c); K.beam([Math.cos(a) * 0.52, 1.5, Math.sin(a) * 0.52], [Math.cos(a + TAU / 4) * 0.52, 1.5, Math.sin(a + TAU / 4) * 0.52], 0.05, 0.05, d); }
      if (red) K.cyl(0, 2.0, 0, 0.62, 0.05, 1.15, 12, c, { base: true }); else K.cyl(0, 2.0, 0, 0.5, 0.5, 0.95, 12, c, { base: true }); K.cyl(0, red ? 3.1 : 2.95, 0, 0.06, 0.06, 0.25, 6, IRON); K.cyl(0, red ? 3.3 : 3.15, 0, 0.11, 0.09, 0.2, 8, red ? [0.5, 0.05, 0.04] : [0.04, 0.4, 0.12]); K.cyl(0, 0.95, 0, 0.24, 0.10, 0.3, 10, [0.20, 0.14, 0.05]);
      const n = marks.filter(function (m) { return m.red === red; }).length, im = new THREE.InstancedMesh(K.geometry(), CBZ.isleSolid, Math.max(1, n)); im.name = red ? "isles-nuns" : "isles-cans"; im.frustumCulled = false; im.count = n; ST.root.add(im); return im;
    };
    cones = make(true); cans = make(false);
    if (CBZ.isleLampSet) hang(CBZ.isleLampSet(function (put, t) { const c = CBZ.camera.position; for (const m of marks) { const dx = m.x - c.x, dz = m.z - c.z; if (dx * dx + dz * dz > 2.5e7) continue; const k = Math.max(0, Math.sin((t / m.blink + m.x * 0.01) * TAU)); if (k > 0.7) put(m.x + m.ox - m.tz * 3.4, (m.y == null ? SEA : m.y) + 3.4, m.z + m.oz + m.tx * 3.4, 0.16, m.red ? RED : GRN, 1); } }));
  }
  function clang(m, k) {
    m.bell = 1.4; const A = CBZ.getAudioCtx && CBZ.getAudioCtx(), P = CBZ.player.pos, d = Math.hypot(m.x - P.x, m.z - P.z), v = 0.12 * k * Math.min(1, 30 / (d + 6)); if (!A || !CBZ.audioSfxBus || v < 0.002) return; const o = CBZ.audioSfxBus(m.x, m.z), t = A.currentTime + d / 340; if (!o) return;
    for (const p of [[620, 1, 1.6], [1490, 0.5, 0.9], [2210, 0.25, 0.5]]) { const w = A.createOscillator(), G = A.createGain(); w.frequency.value = p[0] * (m.red ? 1 : 0.84); G.gain.setValueAtTime(0.0001, t); G.gain.exponentialRampToValueAtTime(v * p[1], t + 0.004); G.gain.exponentialRampToValueAtTime(0.0001, t + p[2]); w.connect(G); G.connect(o); w.start(t); w.stop(t + p[2] + 0.05); }
  }
  function buoyTick(dt, t) {
    if (!cones) return; const c = CBZ.camera.position, V = CBZ.player._vehicle, W = CBZ.islesWeather && CBZ.islesWeather.wind; let a = 0, b = 0, moved = false;
    for (const m of marks) {
      const im = m.red ? cones : cans, i = m.red ? a++ : b++, dx = m.x - c.x, dz = m.z - c.z, d2 = dx * dx + dz * dz; if (d2 > 160000 && m.set) continue; m.set = true; moved = true;
      const x = m.x + m.ox, z = m.z + m.oz, y = seaAt(x, z), e = 1.1, sx = (seaAt(x + e, z) - seaAt(x - e, z)) / (2 * e), sz = (seaAt(x, z + e) - seaAt(x, z - e)) / (2 * e); m.y = y;
      if (V && V.pos && V._hullSpec && dt > 0) {
        // run down: she goes under the bow and comes up again
        const L = (V._hullSpec.loa || 6) / 2, B = (V._hullSpec.beam || 2) / 2 + 0.95, s = Math.sin(V.heading), k = Math.cos(V.heading), qx = x - V.pos.x, qz = z - V.pos.z, f = qx * s + qz * k, r = -qx * k + qz * s; if (Math.abs(f) < L + 0.9 && Math.abs(r) < B) { const sd = r >= 0 ? 1 : -1, w = (B - Math.abs(r)) * 7, v = Math.abs(V.v || 0); m.vx += (-k * sd * w + s * v * 0.5) * Math.min(1, dt * 9); m.vz += (s * sd * w + k * v * 0.5) * Math.min(1, dt * 9); if (m.bell <= 0) { clang(m, Math.min(1.6, 0.5 + v * 0.12)); if (v > 4) V.v *= 0.93; } }
      }
      m.bell -= dt; const kx = W ? W.x * W.sp * 0.05 : 0, kz = W ? W.z * W.sp * 0.05 : 0; m.vx += ((kx - m.ox) * 0.9 - m.vx * 1.1) * dt; m.vz += ((kz - m.oz) * 0.9 - m.vz * 1.1) * dt; m.ox += m.vx * dt; m.oz += m.vz * dt;
      const gx = -sx * 0.9 + m.vx * 0.12 + kx * 0.12, gz = -sz * 0.9 + m.vz * 0.12 + kz * 0.12, px = m.tx, pz = m.tz; m.tx += (gz - m.tx) * Math.min(1, dt * 2.6); m.tz += (-gx - m.tz) * Math.min(1, dt * 2.6);
      if (d2 < 14400 && m.bell <= 0 && dt > 0 && Math.hypot(m.tx - px, m.tz - pz) / dt > 0.16) clang(m, 0.45);
      im.setMatrixAt(i, _m4.compose(_p3.set(m.x + m.ox, y + 0.05, m.z + m.oz), _q4.setFromEuler(_e3.set(m.tx, m.x, m.tz)), _s3.setScalar(1)));
    }
    if (moved) { cones.instanceMatrix.needsUpdate = true; cans.instanceMatrix.needsUpdate = true; }
  }

  /* ======================================================================
     THE LIGHTS SHE CARRIES. Red to port, green to starboard, white ahead and
     astern, each seen only from where the rule says: the colors tell you
     which way she is going when nothing else does.
  ====================================================================== */
  const RED = [1, 0.10, 0.07], GRN = [0.08, 1, 0.38], WHT = [1, 0.95, 0.85], WARM = [1, 0.74, 0.42], _l = [0, 0];
  // each harbor's own light: seconds to a turn, flashes in it
  const LIGHTS = { "port-royal": [10, 1], "highgate": [15, 3], "palm-cay": [6, 1], "ironworks": [20, 4], "saint-anne": [18, 2] };
  function lights() {
    for (const k in ST.stops) { const s = ST.stops[k], q = LIGHTS[k] || [10, 1], y = ground(s.light.x, s.light.z) + 10.74; if (CBZ.isleBeacon) hang(CBZ.isleBeacon({ x: s.light.x, y: y, z: s.light.z, period: q[0], flashes: q[1], len: 620, r: 0.8 })); }
    if (CBZ.isleLampSet) hang(CBZ.isleLampSet(function (put) {
      const cam = CBZ.camera.position, S = now();
      for (const b of ST.boats) {
        if (b.lost > S || !b.car) continue; const q = b.q, dx = cam.x - q.x, dz = cam.z - q.z, d = Math.hypot(dx, dz); if (d > 9000) continue; const a = wrap(Math.atan2(dx, dz) - q.h), big = b.kind === "freighter", y0 = b.car.group ? b.car.group.position.y : SEA, s = Math.sin(q.h), k = Math.cos(q.h), U = UPPER();
        const lamp = function (u, y, v, r, rgb, w) { put(q.x + u * k + v * s, y0 + y, q.z - u * s + v * k, r, rgb, w); };
        if (big) { if (a > -0.05 && a < 1.96) lamp(9.5, 24, -44, 0.28, RED, 1); if (a < 0.05 && a > -1.96) lamp(-9.5, 24, -44, 0.28, GRN, 1); if (Math.abs(a) < 1.96) { lamp(0, 22, 52, 0.3, WHT, 1); lamp(0, 34, -48, 0.3, WHT, 1); } else lamp(0, 12, -68, 0.26, WHT, 1); if (d < 2500) for (const v of [-38, -44, -52]) lamp(a > 0 ? 10.4 : -10.4, 17, v, 0.22, WARM, 0.8); continue; }
        if (a > -0.05 && a < 1.96) lamp(2.4, U + 2.1, 5, 0.16, RED, 1); if (a < 0.05 && a > -1.96) lamp(-2.4, U + 2.1, 5, 0.16, GRN, 1); if (Math.abs(a) < 1.96) lamp(0, U + 5.6, 4.2, 0.18, WHT, 1); else lamp(0, U + 1.4, -11.8, 0.15, WHT, 1);
        if (d < 3000) for (const v of [-10, -6, 4.5]) for (const u of [-3, 3]) lamp(u, 2.45, v, 0.12, WARM, 0.9);
      }
      if (CBZ.seaCraft) for (const c of CBZ.seaCraft.list()) { if (c._sinking || c._hidden || !c.crew.length) continue; const L = c._hullSpec ? c._hullSpec.loa : 6, dx = cam.x - c.pos.x, dz = cam.z - c.pos.z; if (dx * dx + dz * dz > 6e6 || L < 4) continue; const y = c.group.position.y + 1.0 + L * 0.16, a = wrap(Math.atan2(dx, dz) - c.heading), still = c.anchored || Math.abs(c.v) < 0.5; put(c.pos.x, y, c.pos.z, 0.1, still || Math.abs(a) > 1.96 ? WHT : a > 0 ? RED : GRN, 0.9); }
    }));
    if (CBZ.isleSmoke) for (const b of ST.boats) hang(CBZ.isleSmoke(function (o) {
      if (!ST.on || b.lost > now() || !b.car) return false; const q = b.q, big = b.kind === "freighter", s = Math.sin(q.h), k = Math.cos(q.h), v = big ? -52 : -8.4, w = b.car.group ? b.car.group.position.y : SEA; o.x = q.x + v * s; o.z = q.z + v * k; o.y = w + (big ? 32 : UPPER() + 2.7); o.vx = s * q.v; o.vz = k * q.v; o.size = big ? 1.5 : q.lies ? 0.32 : 0.55; }));
  }

  /* ======================================================================
     THE GULLS. One flock for the whole sea, wherever you are in it: each bird
     belongs to something (a roost, a boat, a shoal) and is given to something
     nearer when that is left behind.
  ====================================================================== */
  const NB = PHONE ? 26 : 56, birds = [], srcs = []; let flock = null, srcT = 0, cryT = 3;
  const isBird = function () { return CBZ.birdKit && CBZ.birdKit.flock && CBZ.loftKit && CBZ.loftKit.sweep; };
  function sources() {
    // what a gull would be at, near you; the lists are kept, their places follow
    const c = CBZ.camera.position, keep = new Map(); for (const s of srcs) keep.set(s.key, s); srcs.length = 0;
    const add = function (key, ref, x, y, z, r, h, cap, o) { const d = Math.hypot(x - c.x, z - c.z); if (d > (o.reach || 700)) return; const s = keep.get(key) || { key: key, spots: o.spots || null, use: o.spots ? o.spots.map(function () { return null; }) : null }; s.ref = ref; s.x = x; s.y = y; s.z = z; s.r = r; s.h = h; s.cap = cap; s.fish = !!o.fish; s.d = d; s.n = 0; srcs.push(s); };
    const W = CBZ.islesWild; if (W) for (const p of W.places) if (p.air && p.wx != null) add(p.id, null, p.air.x, 0, p.air.z, p.air.r, p.air.h, (p.perch || []).length + 12, { spots: p.perch, reach: 900 });
    for (const b of ST.boats) if (b.kind === "ferry" && b.car && Math.abs(b.q.v) > 3) add(b.id, b.q, b.q.x, 0, b.q.z, 14, 9, 7, { reach: 420 });
    if (CBZ.seaCraft) for (const q of CBZ.seaCraft.list()) if (q.detailStyle === "trawler" && !q._sinking) add("t" + q._seed, q.pos, q.pos.x, 0, q.pos.z, 15, 8, 16, { fish: true, reach: 620 });
    for (const k in ST.stops) { const s = ST.stops[k]; if (!s.roost) { s.roost = []; const H = s.I.terrain.plan.harbour, w = H.breakwater[1]; for (let i = 0; i < 9; i++) { const f = 0.08 + 0.1 * i, x = w.ax + (w.bx - w.ax) * f, z = w.az + (w.bz - w.az) * f + (i & 1 ? 1.2 : -1.2); s.roost.push({ x: x, y: ground(x, z), z: z }); } } add("bw" + k, null, s.light.x, 0, s.light.z, 30, 17, 14, { spots: s.roost, reach: 560 }); }
    const f = shoal(); if (f) add("shoal", f, f.x, 0, f.z, 17, 13, 22, { fish: true, reach: 900 });
  }
  // a real school near the top of the water: the birds are over it, not over nothing
  const _sh = { x: 0, z: 0, herd: null, t: 0 };
  function shoal() {
    const L = CBZ.cityWildlife, c = CBZ.camera.position; if (!L) return null; const T = now();
    if (_sh.herd && (T > _sh.t || !_sh.herd.members || _sh.herd.members.length < 3)) _sh.herd = null;
    if (!_sh.herd) { let bd = 810000; for (const a of L) { const h = a && !a.dead && a.pos && a.species && a.species.aquatic && a.herd; if (!h || !h.members || h.members.length < 5 || a.pos.y < -9) continue; const dx = a.pos.x - c.x, dz = a.pos.z - c.z, d = dx * dx + dz * dz; if (d < bd && d > 3600) { bd = d; _sh.herd = h; _sh.t = T + 150; } } if (!_sh.herd) return null; }
    let x = 0, z = 0, n = 0; for (const m of _sh.herd.members) if (m && m.pos && !m.dead) { x += m.pos.x; z += m.pos.z; n++; } if (!n) { _sh.herd = null; return null; } _sh.x = x / n; _sh.z = z / n; return _sh;
  }
  function leaveSpot(b) { if (b.spot >= 0 && b.src && b.src.use) b.src.use[b.spot] = null; b.spot = -1; }
  function give(b, i) {
    const c = CBZ.camera.position; let s = null; for (const q of srcs) if (q.n < q.cap && (!s || q.d / (q.fish ? 1.6 : 1) < s.d / (s.fish ? 1.6 : 1))) s = q; if (!s) { b.src = null; return; }
    s.n++; const far = !b.on || Math.hypot(b.x - s.x, b.z - s.z) > 420; b.src = s; b.dir = CBZ.hash01(i, 1, 0xf1) < 0.5 ? 1 : -1; b.ang = Math.random() * TAU; b.rr = s.r * (0.55 + 0.75 * Math.random()); b.hh = s.h * (0.55 + 0.7 * Math.random()); b.next = 6 + Math.random() * 40; b.mode = "air"; b.spot = -1;
    if (!far) return; b.on = true; b.clk = b.clk || {}; b.P = b.P || {}; b.roll = b.pitch = 0;
    if (s.spots && s.spots.length && Math.random() < 0.6) { const k = s.use.findIndex(function (u) { return !u; }); if (k >= 0) { const p = s.spots[k]; s.use[k] = b; b.spot = k; b.mode = "perch"; b.x = p.x; b.y = p.y; b.z = p.z; b.vx = b.vy = b.vz = 0; b.yaw = Math.random() * TAU; return; } }
    b.x = s.x + Math.cos(b.ang) * b.rr; b.z = s.z + Math.sin(b.ang) * b.rr; b.y = Math.max(ground(b.x, b.z), SEA) + b.hh; b.vx = -Math.sin(b.ang) * 8 * b.dir; b.vz = Math.cos(b.ang) * 8 * b.dir; b.vy = 0; b.yaw = Math.atan2(-b.vz, b.vx); void c;
  }
  function up(b, fright) { leaveSpot(b); b.mode = "air"; b.next = 14 + Math.random() * 46; b.panic = fright ? 3 + Math.random() * 2 : 0; b.vy = 2.6; const v = 4; b.vx = Math.cos(b.yaw) * v; b.vz = -Math.sin(b.yaw) * v; }
  function steer(b, tx, ty, tz, v, pull, dt) {
    let dx = tx - b.x, dy = ty - b.y, dz = tz - b.z; const d = Math.hypot(dx, dy, dz) || 1, k = Math.min(v, d * 1.6 + 0.4) / d; let ax = dx * k - b.vx, ay = dy * k - b.vy, az = dz * k - b.vz; const a = Math.hypot(ax, ay, az), m = a > pull ? pull / a : 1; b.vx += ax * m * dt * 1.6; b.vy += ay * m * dt * 1.6; b.vz += az * m * dt * 1.6; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; return d;
  }
  function flight(b, dt, slow) {
    const hs = Math.hypot(b.vx, b.vz), y1 = Math.atan2(-b.vz, b.vx), dy = wrap(y1 - b.yaw), rate = hs > 0.6 ? dy * Math.min(1, dt * 7) : 0; b.yaw = wrap(b.yaw + rate); const BK = CBZ.birdKit;
    b.roll += (BK.bank(hs, dt > 0 ? rate / dt : 0) * -1 - b.roll) * Math.min(1, dt * 4); b.pitch += (Math.atan2(b.vy, Math.max(2, hs)) * 0.75 + 0.05 - b.pitch) * Math.min(1, dt * 4);
    _ck.climb = b.vy / Math.max(1, hs); _ck.slow = slow || hs < 6.5; _ck.panic = b.panic > 0; BK.clock("gull", b.clk, dt, _ck); BK.params("gull", "flap", b.clk.phase, b.P); b.P.flap = b.clk.flap;
  }
  const _ck = { climb: 0, slow: false, panic: false };
  function bird(b, dt, t, p) {
    const s = b.src, BK = CBZ.birdKit; b.next -= dt; if (b.panic > 0) b.panic -= dt;
    if (s.ref) { s.x = s.ref.x; s.z = s.ref.z; }
    if (b.mode === "perch") {
      BK.params("gull", "perch", 0, b.P); b.lt = (b.lt || 0) - dt; if (b.lt <= 0) { b.lt = 0.8 + Math.random() * 3; b.ly = (Math.random() - 0.5) * 1.7; b.lk = Math.random() < 0.15 ? 1 : 0; } b.lw = (b.lw || 0) + ((b.ly || 0) - (b.lw || 0)) * Math.min(1, dt * 9); b.P.yaw = b.lw; if (b.lk) { b.P.head = -0.5; b.P.pitch = 0.35; } b.roll = 0; b.pitch *= 1 - Math.min(1, dt * 6);
      const dx = b.x - p.x, dz = b.z - p.z, V = CBZ.player, near = 5 + Math.hypot(V.vx || 0, V.vz || 0) * 1.1; if (dx * dx + dz * dz < near * near && Math.abs(b.y - p.y) < 6) { up(b, true); for (const o of birds) if (o !== b && o.on && o.mode === "perch" && Math.hypot(o.x - b.x, o.z - b.z) < 9 && Math.random() < 0.8) o.next = Math.random() * 0.5; if (cryT < 1.5) cry(b.x, b.z, 4); } else if (b.next <= 0) up(b, false); return;
    }
    if (b.mode === "float") { const y = seaAt(b.x, b.z); b.y += (y - 0.07 - b.y) * Math.min(1, dt * 10); b.step = ((b.step || 0) + dt * 1.1) % 1; b.yaw += Math.sin(t * 0.4 + b.ang) * 0.3 * dt; b.roll = 0; b.pitch = 0; BK.params("gull", "float", b.step, b.P); if (b.next <= 0 || Math.hypot(b.x - s.x, b.z - s.z) > 60) up(b, false); return; }
    if (b.mode === "land") {
      const q = s.spots && s.spots[b.spot]; if (!q) { up(b, false); return; } const hd = Math.hypot(q.x - b.x, q.z - b.z), d = steer(b, q.x, q.y + Math.min(5, hd * 0.28), q.z, Math.min(9, 1.2 + d0(hd)), 9, dt);
      flight(b, dt, hd < 9); if (hd < 5) { BK.params("gull", "land", b.clk.phase, b.P); b.pitch += (0.5 - b.pitch) * Math.min(1, dt * 5); b.roll *= 0.8; } if (d < 0.35) { b.mode = "perch"; b.x = q.x; b.y = q.y; b.z = q.z; b.vx = b.vy = b.vz = 0; b.next = 25 + Math.random() * 90; } return;
    }
    if (b.mode === "dive") {
      const y = seaAt(b.x, b.z); b.vy -= 13 * dt; b.vx *= 1 - dt * 0.8; b.vz *= 1 - dt * 0.8; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; BK.params("gull", "glide", 0, b.P); b.P.fold = 0.55; b.pitch += (-1.15 - b.pitch) * Math.min(1, dt * 6); b.roll *= 0.9;
      if (b.y <= y + 0.15) { b.y = y; b.vx = b.vy = b.vz = 0; b.mode = "float"; b.next = 1.2 + Math.random() * 5; if (CBZ.waterHit && b.d < 260) CBZ.waterHit(b.x, y, b.z, { kind: "body", mass: 1.4, speed: 5 }); } return;
    }
    // on the wing, round whatever it is
    b.ang += b.dir * 8.2 / b.rr * dt; const gr = b.gT > t ? b.gy : (b.gT = t + 0.4 + 0.3 * Math.random(), b.gy = Math.max(ground(b.x + b.vx, b.z + b.vz), ground(b.x, b.z), SEA)), wob = Math.sin(t * 0.33 + b.ang * 0.5) * 2.2;
    steer(b, s.x + Math.cos(b.ang + b.dir * 0.5) * b.rr, Math.max(gr + 3.5, SEA + b.hh + (s.spots ? Math.max(0, gr * 0.5) : 0)) + wob + (b.panic > 0 ? 9 : 0), s.z + Math.sin(b.ang + b.dir * 0.5) * b.rr, b.panic > 0 ? 13 : s.ref ? 24 : 10.5, b.panic > 0 ? 14 : 9, dt); if (b.y < gr + 0.6) { b.y = gr + 0.6; if (b.vy < 0) b.vy = 1; }
    flight(b, dt, false); if (b.next > 0) return; b.next = 5 + Math.random() * 16;
    if (s.fish) { if (Math.hypot(b.x - s.x, b.z - s.z) < 40 && b.y - SEA > 4 && Math.random() < 0.75) b.mode = "dive"; b.next = 3 + Math.random() * 11; return; }
    if (s.spots) { let k = -1, bd = 1e9; for (let i = 0; i < s.spots.length; i++) { if (s.use[i]) continue; const q = s.spots[i], d = Math.hypot(q.x - b.x, q.z - b.z); if (Math.hypot(q.x - p.x, q.z - p.z) < 14 || d > bd) continue; bd = d; k = i; } if (k >= 0) { s.use[k] = b; b.spot = k; b.mode = "land"; } }
  }
  function d0(h) { return h * 0.85; }
  function cry(x, z, n) {
    cryT = 2.5 + Math.random() * 6; const A = CBZ.getAudioCtx && CBZ.getAudioCtx(), P = CBZ.player.pos, d = Math.hypot(x - P.x, z - P.z), v = 0.10 * Math.min(1, 26 / (d + 10)); if (!A || !CBZ.audioSfxBus || v < 0.003) return; const o = CBZ.audioSfxBus(x, z); if (!o) return; let t = A.currentTime + d / 340; const f = 1050 + Math.random() * 260, F = A.createBiquadFilter(); F.type = "bandpass"; F.frequency.value = 2300; F.Q.value = 1.1; F.connect(o);
    for (let i = 0; i < n; i++) { const L = i ? 0.17 + Math.random() * 0.06 : 0.42, w = A.createOscillator(), G = A.createGain(); w.type = "sawtooth"; w.frequency.setValueAtTime(f * 0.8, t); w.frequency.exponentialRampToValueAtTime(f * (i ? 1.35 : 1.5), t + L * 0.3); w.frequency.exponentialRampToValueAtTime(f * 0.72, t + L); G.gain.setValueAtTime(0.0001, t); G.gain.exponentialRampToValueAtTime(v, t + 0.03); G.gain.exponentialRampToValueAtTime(0.0001, t + L); w.connect(G); G.connect(F); w.start(t); w.stop(t + L + 0.03); t += L + 0.05; }
    setTimeout(function () { try { F.disconnect(); } catch (e) {} }, 4000 + d * 3);
  }
  function gullTick(dt, t) {
    if (!isBird()) return; if (!flock) { flock = CBZ.birdKit.flock("gull", NB, { name: "isles-gulls" }); for (let i = 0; i < NB; i++) birds.push({ on: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, src: null, spot: -1, mode: "air", ang: 0, rr: 10, hh: 8, dir: 1, next: 0, yaw: 0, pitch: 0, roll: 0, panic: 0, clk: {}, P: {}, d: 0, gT: 0, gy: 0 }); }
    if (flock.mesh.parent !== ST.root) { ST.root.add(flock.mesh); ST.root.add(flock.far); }
    const c = CBZ.camera.position, p = CBZ.player.pos; srcT -= dt;
    if (srcT <= 0) { srcT = 1.1; sources(); for (const b of birds) if (b.src && srcs.indexOf(b.src) >= 0) b.src.n++; for (let i = 0; i < NB; i++) { const b = birds[i], gone = !b.src || srcs.indexOf(b.src) < 0; if (!gone) continue; const near = b.on && Math.hypot(b.x - c.x, b.z - c.z) < 320; if (near && b.src && b.src.spots) continue; if (b.src) leaveSpot(b); give(b, i); if (!b.src) b.on = false; } }
    cryT -= dt; let loud = null, ld = 90; flock.begin();
    for (const b of birds) { if (!b.on || !b.src) continue; const dx = b.x - c.x, dz = b.z - c.z; b.d = Math.hypot(dx, b.y - c.y, dz); if (dt > 0) bird(b, dt, t, p); if (b.d > 760) continue; if (b.mode === "air" && b.d < ld) { ld = b.d; loud = b; } _q4.setFromEuler(_e3.set(b.roll, b.yaw, b.pitch, "YZX")); flock.add(_m4.compose(_p3.set(b.x, b.y, b.z), _q4, _s3.setScalar(1)), b.P, b.d > 40); }
    _e3.order = "XYZ"; flock.end(); if (loud && cryT <= 0 && dt > 0) cry(loud.x, loud.z, 1 + Math.floor(Math.random() * 5));
  }
  CBZ.isleBirdsUp = function (x, z, r) { let n = 0; for (const b of birds) if (b.on && b.src && Math.hypot(b.x - x, b.z - z) < r && b.mode !== "dive") { if (b.mode === "perch" || b.mode === "float") b.vy = 2; up(b, true); n++; } if (n) cry(x, z, 6); return n; };

  /* ---- THE POD --------------------------------------------------------------------
     Out between the islands the dolphins of the group (city/wildlife.js has
     them, and knows a bow wave) come across to a boat that is making way: they
     are brought in under the water, ahead and to one side, and find her by
     themselves. Here is what they do when they have: one after another they
     drive up out of the wave, over, and in again nose first. */
  let podT = 25, pod = null;
  function underWay() { const P = CBZ.player, V = P.driving && P._vehicle; if (ride && !ride.b.q.lies && ride.b.q.v > 5) return { x: ride.b.q.x, z: ride.b.q.z, h: ride.b.q.h, v: ride.b.q.v }; return V && V.pos && V._hullSpec && V.v > 5 ? { x: V.pos.x, z: V.pos.z, h: V.heading, v: V.v } : null; }
  function podTick(dt) {
    if ((podT -= dt) > 0) return; podT = 4; const L = CBZ.cityWildlife, c = CBZ.camera.position, b = underWay(); if (!L || !b) return;
    for (const k in ST.stops) { const I = ST.stops[k].I; if (Math.hypot(b.x - I.x, b.z - I.z) < I.R + 480) return; }
    let hr = null; for (const a of L) { const h = a && !a.dead && a.species && a.species.id === "dolphin" && a.herd; if (!h || !h.members || h.members.length < 3 || h === pod) continue; if (h.members.every(function (m) { return m.dead || !m.pos || Math.hypot(m.pos.x - c.x, m.pos.z - c.z) > 420; })) { hr = h; break; } }
    if (!hr) { podT = 30; pod = null; return; }
    pod = hr; podT = 190 + 170 * Math.random(); const sd = Math.random() < 0.5 ? -1 : 1, f = 34 + b.v * 5, s = Math.sin(b.h), k = Math.cos(b.h), x = b.x + s * f + k * sd * 62, z = b.z + k * f - s * sd * 62; let m0 = hr.members.find(function (m) { return m && !m.dead && m.pos; }); const ox = m0.pos.x, oz = m0.pos.z;
    for (const m of hr.members) { if (!m || !m.pos) continue; const jx = Math.max(-9, Math.min(9, m.pos.x - ox)), jz = Math.max(-9, Math.min(9, m.pos.z - oz)); m.pos.x = x + jx; m.pos.z = z + jz; m.heading = PI / 2 - b.h; if (m.home) { m.home.x = m.pos.x; m.home.z = m.pos.z; } if (m._mm) { m._mm.v = Math.min(14, b.v); m._mm.fat = 0; } }
    hr.cx = x; hr.cz = z; hr.heading = PI / 2 - b.h; if (hr._mm) { hr._mm.cool = 0; hr._mm.rideT = 0; hr._mm.scanT = 0; hr._mm.H = hr.heading; }
  }
  // (after city/wildlife.js has set where each of them swims this frame)
  CBZ.onUpdate(47.3, function (dt) {
    if (!live() || !CBZ.cityWildlife) return; const c = CBZ.camera.position; dt = Math.min(0.05, dt || 0);
    for (const a of CBZ.cityWildlife) {
      if (!a || a.dead || !a.species || a.species.id !== "dolphin" || !a._mm || a.ridden) continue; const l = a._isle || (a._isle = { t: 1 + 5 * Math.random(), on: 0, y: 0, vy: 0, p: 0, wet: true }), G = a.group;
      if (l.on === 0) { if (!(a._mm.bow > 0) || !(a._mm.v > 5) || !G || G.visible === false || (l.t -= dt) > 0) continue; if (Math.hypot(G.position.x - c.x, G.position.z - c.z) > 160) { l.t = 2; continue; } l.on = 1; l.y = 0; l.vy = 6.6 + 1.1 * Math.random(); l.wet = true; l.p = 0; }
      if (l.on === 1) {
        l.vy -= 9.81 * dt; l.y += l.vy * dt; const y = G.position.y + l.y, sea = seaAt(G.position.x, G.position.z), wet = y < sea + 0.1; if (wet !== l.wet) { l.wet = wet; if (CBZ.waterHit) CBZ.waterHit(G.position.x, sea, G.position.z, { kind: "body", mass: wet ? 170 : 40, speed: Math.abs(l.vy) * 0.8 }); if (CBZ.isleGlimmer) CBZ.isleGlimmer(G.position.x, sea, G.position.z, 14, 1.2, 1.2); }
        const want = Math.atan2(l.vy, Math.max(5, a._mm.v)); l.p += (want - l.p) * Math.min(1, dt * 9); if (l.y <= 0) { l.on = 2; l.y = 0; l.t = 0.6; } else { G.position.y = y; G.rotation.z = l.p; a._poseOwn = true; continue; }
      }
      // back under: she levels out below, and goes again in a while
      l.p *= 1 - Math.min(1, dt * 5); G.rotation.z = l.p; a._poseOwn = true; if ((l.t -= dt) <= 0) { l.on = 0; l.t = 2.5 + 7 * Math.random(); }
    }
  });

  /* ---- WHAT A SHOT FROM THE FORT DOES TO A HULL -------------------------------- */
  function boxed(rec, x, y, z) { if (!rec || !rec.pos || !rec.group || rec._sinking) return false; const s = rec._hullSpec || (rec.model || {}), L = (s.loa || 7) / 2, B = (s.beam || 2.4) / 2 + 0.2, dx = x - rec.pos.x, dz = z - rec.pos.z; if (Math.abs(dx) > L + 1 || Math.abs(dz) > L + 1) return false; inside(rec, x, z, _l); const top = L > 60 ? 26 : L > 15 ? 6.5 : 0.8 + L * 0.32; return Math.abs(_l[0]) < B && Math.abs(_l[1]) < L && y > rec.group.position.y - 1.2 && y < rec.group.position.y + top; }
  CBZ.islesHullAt = function (x, y, z) { if (!live() || y > 40) return null; if (CBZ.seaCraft) for (const c of CBZ.seaCraft.list()) if (boxed(c, x, y, z)) return c; for (const c of CBZ.cityCars || []) if (c && !c.dead && c._world === MODE && (c._route || (CBZ.isMarineHull && CBZ.isMarineHull(c))) && boxed(c, x, y, z)) return c; return null; };
  CBZ.islesHullShot = function (rec, x, y, z, n) {
    if (CBZ.cityExplosion) safe(function () { CBZ.cityExplosion(x, z, { y: y, power: 0.45, radius: 4, byPlayer: true, cause: "cannon", airburst: true }); });
    if (CBZ.isleSmokePuff) CBZ.isleSmokePuff(x, y, z, 0, 1.5, 0, 6); CBZ.isleBirdsUp(x, z, 260);
    // twenty-four pounds of iron through the waterline: a skiff is gone, a trawler stands a few
    if (rec._seaCraft) { const t = rec._hullSpec && rec._hullSpec.massT || 1; CBZ.seaCraft.hurt(rec, 620 * (n || 1), { flood: t < 5 }); if (!rec._sinking && CBZ.seaCraft.alarm) CBZ.seaCraft.alarm(x, z, 160, true); }
    else if (CBZ.cityDamageCar) safe(function () { CBZ.cityDamageCar(rec, rec._route ? 30 : 240 * (n || 1), { byPlayer: true, cause: "cannon" }); });
    if (CBZ.cityAddStars && rec !== CBZ.player._vehicle) CBZ.cityAddStars(2, "Firing on a ship");
  };

  /* ---- THE WATCH ---------------------------------------------------------------- */
  let foghorn = 8;
  CBZ.onUpdate(38.9, function (dt) {
    if (!live() || !CBZ.player || !CBZ.player.pos || !CBZ.camera) return; dt = Math.min(0.1, dt || 0); const t = (CBZ.now || 0) / 1000;
    stockTick(dt); gateTick(dt, now()); buoyTick(dt, t); gullTick(dt, t); engines(dt); podTick(dt);
    // thick weather: the nearest light speaks, two notes, twice a minute
    if (murk() > 0.5 && (foghorn -= dt) <= 0) { foghorn = 28; const p = CBZ.player.pos; let b = null, bd = 3200; for (const q of CBZ.islesLights ? CBZ.islesLights.beacons : []) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } } if (b) { blast(b.x, b.z, { f: 128, n: 1, len: 2.2, vol: 0.55 }); blast(b.x, b.z, { f: 92, n: 1, len: 1.4, vol: 0.5 }); } }
  });

  function hang(h) { if (h && h.drop) ST.drops.push(h); return h; }
  function boot(root, isles, origin) {
    if (ST.on) leave(); ST.on = true; ST.first = true; ST.root = new THREE.Group(); ST.root.name = "isles-sea"; root.add(ST.root); CBZ.islesSea.root = ST.root;
    timetable(isles, origin); buoys(); lights(); for (const b of ST.boats) at(b, now(), b.q); CBZ.islesSea.boats = ST.boats;
  }
  function leave() {
    if (!ST.on) return; hush(); pod = null; podT = 25; if (CBZ.seaCraft) { clearStock(); CBZ.seaCraft.reset(); } ST.drops.splice(0).forEach(function (h) { h.drop(); });
    for (const c of ST.loose.splice(0)) if (!c._scrapped && CBZ.cityScrapCar) safe(function () { CBZ.cityScrapCar(c); });
    settle(); ashore.splice(0).forEach(leaveMan);
    for (const b of ST.boats) { b.men.forEach(leaveMan); b.men = []; const c = b.car; b.car = null; if (c && !c.player) { c._route = null; c._persist = false; if (CBZ.cityScrapCar) safe(function () { CBZ.cityScrapCar(c); }); } }
    for (const k in ST.stops) { const s = ST.stops[k]; if (s.bar && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany([s.bar]); s.bar = null; }
    if (flock) { ST.root.remove(flock.mesh); ST.root.remove(flock.far); for (const b of birds) { b.on = false; b.src = null; b.spot = -1; } } srcs.length = 0; _sh.herd = null; ride = null;
    for (const m of [cones, cans, gates]) if (m) { m.geometry.dispose(); m.dispose(); } cones = cans = gates = null; marks.length = 0;
    if (ST.root.parent) ST.root.parent.remove(ST.root); ST.on = false; ST.root = null; ST.boats = []; ST.stops = {}; ST.piers = []; ST.lines = []; CBZ.islesSea.root = null; CBZ.islesSea.boats = [];
  }
  CBZ.islesSea = { root: null, boats: [], boot: boot, leave: leave, at: at, next: next, now: now, stops: function () { return ST.stops; }, lines: function () { return ST.lines; }, pier: pier, pierFar: pierFar, wait: wait, rest: rest, ride: function () { return ride; }, marks: marks, birds: birds, sources: srcs, stock: function () { return ST.stock; }, blast: blast };
})();
