/* ============================================================
   warlord/war/anc_siege.js : A TOWN WALL, AND MEN WHO WANT TO BE BEHIND IT.

   When an army stands before a town the watch does not come out into a field:
   it goes up on the wall (sim.js: battle.walls). This file is that wall as a
   place, and everything the two sides do about it. No pictures here
   (anc_walls.js has the stones), so it runs in a plain script like anc_sim.js.

     SI.plan({ seed, dir })     where the wall, gate, towers and stairs are
     SI.create(B, P, D, api)    the siege in a battle that anc_sim.js runs

   THE WALL IN ITS OWN MEASURE. x runs along it; b is how far inside it one is:
   b < 0 before it, |b| < half in or on it, b > 0 in the town. A man who is up
   there has m.top; the stairs belong to the top until their last step.

   HOW IT IS FOUGHT
     Two men carry a ladder. If one falls it lies there until another takes his
     end. They walk it up against a gap in the battlements, and then it is one
     man after the other, both hands on the rungs, with nothing before his face.
     The defenders push it off if there are few on it, and cut at the first
     head that comes over the edge.
     Eight carry the trunk that opens the gate, under stones.
     Whoever gets over the wall goes down the stairs and lifts the bar.
     When the gate is open it is decided in the gate.
============================================================ */
(function (root) {
  "use strict";
  const CBZ = root.CBZ || (root.CBZ = {}), W = CBZ.warlord || (CBZ.warlord = {}), WAR = W.war || (W.war = {});
  const SI = (WAR.ancSiege = {});
  const PI = Math.PI;
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ============================================================ the place
  SI.plan = function (o) {
    let s = ((o.seed | 0) ^ 0x2c1b3c6d) >>> 0;
    const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const dir = o.dir < 0 ? -1 : 1, pit = 1.6;                    // pit: from one battlement to the next
    const P = {
      dir, z: dir * 24, y: 1.5, H: 4.7, half: 1.25, par: 1.05, mer: 1.75, pit, gx: Math.round((rnd() - 0.5) * 8) * pit, gw: 1.7, gh: 3.3,
      towers: [], tw: 1.7, td: 2.0, stairs: [], run: 7.5, sw: 1.3, len: 170,
      LEN: 6.3, PHI: 1.265, FO: 1.9,                              // a ladder: how long, how steep, how far out its foot stands
      yawIn: dir > 0 ? 0 : PI, yawOut: dir > 0 ? PI : 0,
    };
    for (const q of [-1, 1]) { for (let k = 0; k < 7; k++) P.towers.push(P.gx + q * (4.6 + 24 * k)); P.stairs.push({ x: P.gx + q * 8, s: q }); }
    P.b = (z) => (z - P.z) * dir;
    P.zOf = (b) => P.z + b * dir;
    P.top = P.y + P.H;
    // the ground is levelled where the wall stands and behind it
    P.flat = function (x, z, y) { const b = P.b(z), k = ss(-15, -5, b) * (1 - ss(95, 160, b)); return y + (P.y - y) * k; };
    P.stair = (x) => (Math.abs(x - P.stairs[0].x) < Math.abs(x - P.stairs[1].x) ? P.stairs[0] : P.stairs[1]);
    P.along = (st, x) => (x - st.x) * st.s / P.run;               // 0 its top step, 1 its foot
    P.topY = function (x, b) { if (b <= P.half) return P.top; const st = P.stair(x); return P.y + P.H * (1 - cl(P.along(st, x), 0, 1)); };
    // stone at the height of a man's chest here, or a gap he looks through
    P.merlon = (x) => { const f = x / pit - Math.floor(x / pit); return f < 0.53; };
    P.gap = (x) => (Math.floor(x / pit) + 0.765) * pit;
    P.cover = (x) => (Math.floor(x / pit) + 0.265) * pit;
    P.clear = (x) => Math.abs(x - P.gx) > P.gw + 1 && P.towers.every((t) => Math.abs(x - t) > P.tw + 0.7);
    P.open = false;

    /* NOBODY WALKS THROUGH STONE. Called when a body has moved from (x0, z0):
       puts it back on its side of a face, onto the stairs, or off their foot. */
    P.keep = function (m, x0, z0) {
      let b = P.b(m.z); const b0 = P.b(z0), S = P.half + 0.34, st = P.stair(m.x), k = P.along(st, m.x);
      if (m.top) {
        b = Math.max(-0.78, b);
        if (b0 <= 1.0) { if (b > 1.0 && (k < -0.16 || k > 0.10)) b = 1.0; }
        else if (k > 0.10) b = Math.max(b, 1.55);
        else if (k < -0.16 && b > 1.0) { m.x = st.x - st.s * 0.16 * P.run; }
        b = Math.min(b, 2.32); if (k > 1 && b > P.half) m.top = 0;
        m.x = cl(m.x, -P.len + 30, P.len - 30);
      } else {
        if (Math.abs(b) < S) {
          const inGate = Math.abs(m.x - P.gx) < P.gw - 0.25 || Math.abs(b0) < P.half && Math.abs(x0 - P.gx) < P.gw;
          if (P.open && inGate) m.x = cl(m.x, P.gx - P.gw + 0.3, P.gx + P.gw - 0.3); else b = (Math.abs(b0) > 0.01 ? b0 : -1) < 0 ? -S : S;
        }
        if (b > 0 && b < P.half + P.sw + 0.32 && k > -0.08 && k < 1) { if (P.along(st, x0) >= 0.93 && b > 1.3) { m.top = 1; b = cl(b, 1.55, 2.3); } else b = P.half + P.sw + 0.32; }
        if (b < 0) for (const t of P.towers) { const w = P.tw + 0.35, d = P.half + P.td + 0.35; if (Math.abs(m.x - t) < w && b > -d) { if (b0 <= -d + 0.05) b = -d; else m.x = t + (x0 < t ? -w : w); } }
      }
      m.z = P.zOf(b);
    };
    /* THE NEXT STEP TOWARD A PLACE: (x, b) on the ground (lv 0) or up there
       (lv 1). Through the gate if it is open, by the stairs. -> WP */
    const WP = { x: 0, z: 0 };
    P.way = function (m, x, b, lv) {
      const mb = P.b(m.z), from = m.top ? 2 : mb < 0 ? 0 : 1, to = lv ? 2 : b < 0 ? 0 : 1, st = P.stair(m.x), k = P.along(st, m.x), foot = st.x + st.s * (P.run + 1.1); let tx = x, tb = b;
      if (from === 2 && to !== 2) { if (mb < 1.15) { tx = st.x; tb = Math.abs(m.x - st.x) < 0.7 ? 1.95 : 0.35; } else { tx = foot; tb = 1.95; } }
      else if (from === 2 && mb > 1.15) { tx = st.x; tb = k > 0.08 ? 1.95 : 0.3; }
      else if (from === 1 && to === 2) { if (k < 1) { tx = foot; tb = 3.4; } else if (Math.abs(mb - 1.95) < 0.3) { tx = st.x; tb = 1.95; } else { tx = foot; tb = 1.95; } }
      else if (from === 1 && mb < P.half + P.sw + 0.6 && k > 0.9 && k < 1.5) { tx = Math.max(k, 1.05) * P.run * st.s + st.x; tb = 3.6; }          // off the last step, and round the side of the stairs
      else if (from !== to) { const q = from ? 1 : -1; tx = P.gx; tb = !P.open || Math.abs(m.x - P.gx) > 1.1 && Math.abs(mb) > P.half ? q * 2.5 : -q * 3.4; }
      WP.x = tx; WP.z = P.zOf(tb); return WP;
    };
    // a thing in the air that would go through stone. -> true: it is done with
    P.stop = function (p, x0, z0) {
      const b0 = P.b(z0), b = P.b(p.z);
      if (b0 < -P.half && b >= -P.half) {
        const gate = P.open && Math.abs(p.x - P.gx) < P.gw && p.y < P.y + P.gh;
        if (!gate && p.y < P.top + (P.merlon(p.x) ? P.mer : P.par)) { p.x = x0; p.z = P.zOf(-P.half - 0.06); p.vx *= 0.1; p.vz *= -0.1; p.vy = Math.min(p.vy, 0) * 0.3; return false; }
      }
      if (Math.abs(b) < P.half && p.y <= P.top && p.y > P.top - 1.4) { p.y = P.top; return true; }
      return false;
    };
    // is there stone at this point (for an eye that looks along a line)
    P.solid = function (x, y, z) { const b = P.b(z); return Math.abs(b) < P.half && y < P.top + (b < -P.half + 0.4 ? (P.merlon(x) ? P.mer : P.par) : 0) && !(Math.abs(x - P.gx) < P.gw && y < P.y + P.gh && P.open); };
    return P;
  };

  // ============================================================ the siege
  SI.create = function (B, P, D, api) {
    const { men, units, R, rr, around, act, ev, loose, fights, alive, yieldTo, slot, turn } = api;
    const A = 1 - D, GO = { advance: 1, charge: 1, flank: 1 }, G = { x: 0, z: 0, max: 1, face: 0, look: 0 }, AT = { x: 0, y: 0, z: 0 };
    const gate = { hp: 100, open: false, t: 0, jolt: 0, bar: 0, how: "" };
    const SG = { P, D, A, ladders: [], ram: null, gate, over: 0, wall0: 0 };
    const zone = (m) => (m.top ? 2 : P.b(m.z) < 0 ? 0 : 1);
    SG.zone = zone;
    SG.floor = (m) => (m.top ? P.topY(m.x, P.b(m.z)) : api.H(m.x, m.z));
    // can these two get at one another, as they stand
    SG.meets = function (m, q) {
      if (Math.abs((q.y || 0) - (m.y || 0)) > 1.5) return false; if (m.top || q.top || q.lad || m.lad) return true;
      return P.b(m.z) < 0 === P.b(q.z) < 0 || P.open && Math.abs(m.x - P.gx) < 3 && Math.abs(q.x - P.gx) < 3;
    };
    function to(m, x, b, lv, max) { const w = P.way(m, x, b, lv); G.x = w.x; G.z = w.z; G.max = max; G.look = 0; const dx = G.x - m.x, dz = G.z - m.z; G.face = dx * dx + dz * dz > 0.25 ? Math.atan2(dx, dz) : m.yaw; return G; }

    // ---------------------------------------------------------- who starts where, with what
    SG.muster = function () {
      const SA = B.sides[A], SDf = B.sides[D], foot = SA.line.concat(SA.back), big = foot.slice().sort((a, b) => b.men.length - a.men.length);
      // one body brings the trunk for the gate, the rest bring ladders
      let ramU = null; const total = foot.reduce((n, u) => n + u.men.length, 0);
      if (total >= 14) { ramU = big.filter((u) => u.men.length >= 8).sort((a, b) => Math.abs(a.x - P.gx) - Math.abs(b.x - P.gx))[0] || null; }
      for (const u of foot.concat(SA.front)) { u.reserve = 0; u.job = u === ramU ? "ram" : u.K.loose ? "shoot" : "ladder"; }
      const lad = foot.filter((u) => u.job === "ladder" || total < 22); lad.sort((a, b) => a.x - b.x);
      const taken = []; const spotAt = function (x) { let best = P.gap(x), bd = 1e9; for (let i = -14; i <= 14; i++) { const q = P.gap(x + i * P.pit), d = Math.abs(q - x) + (taken.some((t) => Math.abs(t - q) < 2.6) ? 99 : 0); if (P.clear(q) && d < bd) { bd = d; best = q; } } taken.push(best); return best; };
      lad.forEach(function (u, i) {
        const side = lad.length === 1 ? (R() < 0.5 ? -1 : 1) : (i + 0.5) / lad.length * 2 - 1, n = Math.max(1, Math.min(3, Math.round(u.men.length / 9)));
        u.px = P.gx + side * 24 + Math.sign(side || 1) * 3; for (let j = 0; j < n; j++) SG.ladders.push({ i: SG.ladders.length, u, x: spotAt(u.px + (j - (n - 1) / 2) * 4.2), o: (j - (n - 1) / 2) * 3.4, st: "carry", t: 0, a: [null, null], climb: [], phi: PI, v: 0, push: 0, def: 0, call: 0, staff: 0, bx: 0, bz: 0, dx: 0, dz: 1, alone: 0 });
      });
      if (ramU) { ramU.px = P.gx; SG.ram = { x: P.gx, b: P.b(ramU.z) + 5.5, st: "carry", t: 0, off: 0, crew: new Array(8).fill(null), u: ramU, staff: 0, n: 0, way: 0, hits: 0 }; }
      for (const u of SA.front) u.px = cl(u.x, -26, 26) * 0.8 + P.gx * 0.2;
      for (const u of foot.concat(SA.front)) { if (u.px == null) u.px = P.gx; u.x = u.px * 0.75; u.z = P.zOf(u.K.loose ? -38 : -47); u.yaw = P.yawIn; for (const m of u.men) { const p = slot(u, m); m.x = p.x; m.z = p.z; m.yaw = u.yaw; } }
      for (const L of SG.ladders) { for (const j of [0, 1]) hire(L, j); const f = L.a[0], r = L.a[1], u = L.u; if (f) place(f, u.x + L.o, P.b(u.z) + 6.2); if (r) place(r, u.x + L.o, P.b(u.z) + 2.6); }
      if (SG.ram) for (let j = 0; j < 8; j++) { const m = crewman(j); if (m) { ramSlot(j); m.x = AT.x; m.z = AT.z; m.glue = 1; } }
      // the watch: most of it along the edge, some in the square behind the gate
      const all = SDf.line.concat(SDf.back, SDf.front), up = [], back = []; let keep = 0; for (const u of all) keep += u.men.length; keep = keep >= 10 ? Math.round(keep * 0.28) : 0;
      for (const u of all) { u.reserve = 0; u.yaw = P.yawOut; u.x = P.gx; u.z = P.zOf(0); for (const m of u.men) { m.st = "siege"; m.stones = 5; m.yaw = P.yawOut; } }
      for (const u of all.slice().sort((a, b) => (a.K.loose ? 1 : 0) - (b.K.loose ? 1 : 0) || b.men.length - a.men.length)) for (let i = u.men.length - 1; i >= 0; i--) (back.length < keep && i >= u.men.length * 0.4 && !u.men[i].cap ? back : up).push(u.men[i]);
      const files = Math.max(3, Math.ceil(keep / 2)); back.forEach(function (m, i) { m.post = { x: P.gx + (i % files - (files - 1) / 2) * 1.05, b: 8.5 + ((i / files) | 0) * 1.25, lv: 0 }; place(m, m.post.x, m.post.b); m.yaw = P.yawOut; });
      const w = Math.min(33, 7 + up.length * 1.0); up.sort((a, b) => (a.K.loose ? 1 : 0) - (b.K.loose ? 1 : 0) || a.i - b.i);
      up.forEach(function (m, i) { const q = (i * 0.618034) % 1 * 2 - 1; m.post = { x: P.gap(P.gx + Math.sign(q) * Math.pow(Math.abs(q), 1.15) * w), b: -0.5, lv: 1 }; m.x = m.post.x; m.z = P.zOf(-0.5); m.top = 1; m.y = P.top; if (m.w === "pike") m.w = "spear"; });
      for (const m of men) if (m.post) m.post0 = m.post;
      SG.wall0 = up.length; for (const m of men) m.y = SG.floor(m);
    };
    function place(m, x, b) { m.x = x; m.z = P.zOf(b); m.yaw = P.yawIn; }

    // ---------------------------------------------------------- a pair of hands
    function spare(x, z, r, u0) {                       // the nearest man in the ranks who has nothing else to do
      let best = null, bd = r; for (const u of units) { if (u.s !== A || u.rout || u0 && u !== u0) continue; for (const m of u.men) { if (m.st !== "form" || m.bear || m.act && m.act.at || m.cap && u.men.length > 3) continue; const d = Math.hypot(m.x - x, m.z - z) + (u.job === "shoot" && m.jav > 0 ? 12 : 0) + m.fat * 4; if (d < bd) { bd = d; best = m; } } } return best;
    }
    function hire(L, j) { const e = end(L, j), m = spare(e.x, e.z, 34, L.u) || spare(e.x, e.z, 18, null); if (!m) return null; m.st = "haul"; m.haul = L; m.hj = j; m.glue = 0; m.foe = null; L.a[j] = m; return m; }
    function crewman(j) { const r = SG.ram; ramSlot(j); const m = spare(AT.x, AT.z, 30, r.u) || spare(AT.x, AT.z, 16, null); if (!m) return null; m.st = "haul"; m.haul = r; m.hj = j; m.glue = 0; m.foe = null; if (m.w === "pike") m.w = "sword"; r.crew[j] = m; return m; }
    function release(m) { if (!m) return; const h = m.haul; m.haul = null; m.glue = 0; if (h && h.a) { if (h.a[m.hj] === m) h.a[m.hj] = null; } else if (h && h.crew && h.crew[m.hj] === m) h.crew[m.hj] = null; if (m.st === "haul") m.st = SG.wake(m); }
    SG.release = release;
    // what he is when he is on his feet again
    SG.wake = (m) => (m.s === D ? "siege" : zone(m) !== 0 ? "siege" : m.u && !m.u.rout ? "form" : "rout");

    // ---------------------------------------------------------- ladders
    // where one end of it lies (0: the end that goes first)
    function end(L, j) { const k = j ? 0.5 : L.phi === PI && L.st === "lie" ? P.LEN - 0.5 : P.LEN - 0.5; AT.x = L.bx + L.dx * k; AT.z = L.bz + L.dz * k; return AT; }
    /* The point s (0..1) along a ladder that stands at the wall, and a man on
       its outer side there. */
    SG.rung = function (L, s, out) { const c = Math.cos(L.phi), y = Math.sin(L.phi), b = -P.half - P.FO + c * s * P.LEN - 0.26 * y; out.x = L.x; out.z = P.zOf(b); out.y = P.y + Math.max(0, y * s * P.LEN); return out; };
    // foot and direction of it, however it lies or stands, for whoever draws it
    SG.lay = function (L, o) {
      if (L.st === "raise" || L.st === "up" || L.st === "fall") { o.x = L.x; o.y = P.y + 0.04; o.z = P.zOf(-P.half - P.FO); o.dx = 0; o.dy = Math.sin(L.phi); o.dz = Math.cos(L.phi) * P.dir; return o; }
      if (L.st === "carry") { const f = L.a[0], r = L.a[1]; if (f && r) { const dx = f.x - r.x, dz = f.z - r.z, d = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz); L.dx = dx / d; L.dz = dz / d; const x = (f.x + r.x) / 2 - Math.cos(yaw) * 0.27, z = (f.z + r.z) / 2 + Math.sin(yaw) * 0.27; L.bx = x - L.dx * P.LEN / 2; L.bz = z - L.dz * P.LEN / 2; o.x = L.bx; o.z = L.bz; o.y = (f.y + r.y) / 2 + 1.46; o.dx = L.dx; o.dz = L.dz; o.dy = (f.y - r.y) / d; return o; } }
      o.x = L.bx; o.z = L.bz; o.y = api.H(L.bx, L.bz) + 0.07; o.dx = L.dx; o.dz = L.dz; o.dy = 0; return o;
    };
    const lay = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
    function head(L) { let f = null, bd = 1.05; for (const q of around(L.x, P.zOf(-0.4), 1.4)) if (q.s === D && q.top && fights(q)) { const d = Math.abs(q.x - L.x); if (d < bd) { bd = d; f = q; } } return f; }
    function stepLadder(L, dt) {
      L.t += dt; for (const j of [0, 1]) { const m = L.a[j]; if (m && (m.haul !== L || m.st !== "haul")) { L.a[j] = null; } }
      if (L.st === "broke") return;
      if (P.open && L.st !== "raise" && L.st !== "fall") { if (L.st === "carry" && (L.a[0] || L.a[1])) { SG.lay(L, lay); L.st = "lie"; } release(L.a[0]); release(L.a[1]); }          // nobody needs it now
      if (!L.u || L.u.rout || !L.u.men.length) L.u = units.find((u) => u.s === A && !u.rout && u.men.length > 3 && !u.K.loose) || L.u;
      const u = L.u, go = GO[u.order.k] && !u.rout && B.phase === "fight"; L.staff -= dt;
      if (L.st === "carry" || L.st === "lie") {
        if (L.staff <= 0 && B.phase === "fight" && !u.rout && !P.open) { L.staff = 0.7; for (const j of [0, 1]) if (!L.a[j]) { hire(L, j); break; } }
        // nobody comes for the other end: he leaves it and helps where two can do something
        L.lone = !L.a[0] !== !L.a[1] ? (L.lone || 0) + dt : 0; if (L.lone > 5) { L.lone = 0; L.staff = 7 + L.i * 4; if (L.st === "carry") { L.st = "lie"; ev("ladderdown", L.bx, L.bz, L.i); } release(L.a[0]); release(L.a[1]); return; }
        const f = L.a[0], r = L.a[1];
        if (L.st === "carry") {
          if (!f || !r) { L.alone += dt; if (L.alone > 0.35) { L.st = "lie"; L.t = 0; ev("ladderdown", L.bx, L.bz, L.i); } } else { L.alone = 0; SG.lay(L, lay); if (go && Math.hypot(f.x - L.x, P.b(f.z) + P.half + P.FO + 0.5) < 0.75) { L.st = "raise"; L.t = 0; L.phi = PI; ev("ladder", L.x, f.z, L.i); } }
        } else if (f && r) { const a = end(L, 0), d0 = Math.hypot(a.x - f.x, a.z - f.z), q = end(L, 1), d1 = Math.hypot(q.x - r.x, q.z - r.z); if (d0 < 1.0 && d1 < 1.0) { L.lift = (L.lift || 0) + dt; if (L.lift > 0.7) { L.st = "carry"; L.t = 0; L.lift = 0; } } }
        return;
      }
      if (L.st === "raise") {
        if (!L.a[0] && !L.a[1]) { L.st = "fall"; L.v = 0.2; return; }
        const T = L.a[0] && L.a[1] ? 2.6 : 4.4; L.k = Math.min(1, (L.k || 0) + dt / T); L.phi = PI + (P.PHI - PI) * ss(0, 1, L.k); if (L.k >= 1) { L.st = "up"; L.t = 0; L.k = 0; L.phi = P.PHI; L.push = 0; L.call = 0.2; ev("ladderup", L.x, P.zOf(-P.half), L.i); const m = L.a[1]; if (m) { release(m); climbOn(m, L); } }
        return;
      }
      if (L.st === "up") {
        L.call -= dt; const c = L.climb, low = c.reduce((s, m) => Math.min(s, m.hi), 9);
        if (go && L.call <= 0 && c.length < 4 && low > 0.2 && !(P.open && R() < 0.8)) { const m = spare(L.x, P.zOf(-6), 17, null); L.call = m ? 1.0 : 0.6; if (m) { climbOn(m, L); L.none = 0; } else if (!c.length && (L.none = (L.none || 0) + 1) > 6 && L.a[0]) { const h = L.a[0]; release(h); climbOn(h, L); L.none = 0; } }          // (the last of them does not stand there and hold it for nobody)
        // hands on it up there: they have it over if nobody holds the foot and few hang on it
        let n = 0, near = false; for (const m of c) { if (m.hi > 0.66) near = true; } for (const m of around(L.x, P.zOf(-0.4), 1.5)) if (m.task === L && m.s === D && m.top && fights(m) && m.pose === "shove") n++;
        L.push = Math.max(0, L.push + dt * (near ? -0.25 : n ? 0.10 * n - 0.045 * c.length - (L.a[0] ? 0.05 : 0) : -0.10)); if (L.push >= 1) { L.st = "fall"; L.v = 0.25; L.t = 0; ev("topple", L.x, P.zOf(-P.half - 1), L.i); if (c.length) for (const q of units) if (q.s === A && q.live && Math.abs(q.x - L.x) < 14) q.mor -= 0.025; }
        return;
      }
      if (L.st === "fall") {                            // out it goes, with whoever is on it
        L.v += (0.5 + 2.6 * Math.max(0, -Math.cos(L.phi) + 0.35)) * dt; L.phi = Math.min(PI, L.phi + L.v * dt); if (L.phi < PI) return;
        const v = 2 + L.v * 2; for (const m of L.climb.slice()) { const h = m.hi * P.LEN; SG.off(m); m.air = 0; m.y = SG.floor(m); m.hp -= h * rr(4, 11) + 4; if (m === B.you) { ev("youhit", m.x, m.z, 30); if (m.hp <= 0) api.fall(m, null, 0, -P.dir, "crush"); } else if (m.hp <= 0) api.fall(m, null, 0, -P.dir * v, "crush"); else api.knock(m, 0, -P.dir * 1.2); }
        ev("ladderfell", L.x, P.zOf(-6), L.i); L.bx = L.x; L.bz = P.zOf(-P.half - P.FO); L.dx = 0; L.dz = -P.dir; for (const j of [0, 1]) release(L.a[j]); L.phi = PI; L.v = 0; L.k = 0; L.push = 0; L.t = 0; L.st = R() < 0.30 && SG.ladders.some((q) => q !== L && q.st !== "broke") ? "broke" : "lie";
        // the end that goes first is the far one now: turn it about for the next pair
        const ex = L.bx + L.dx * P.LEN, ez = L.bz + L.dz * P.LEN; L.bx = ex; L.bz = ez; L.dx = -L.dx; L.dz = -L.dz;
      }
    }

    // ---------------------------------------------------------- one man on it
    function climbOn(m, L) { m.st = m === B.you ? m.st : "climb"; m.lad = L; m.hi = m === B.you ? 0 : -1; m.down = 0; m.wait = 0; m.ov = 0; m.foe = null; if (m.w === "pike") m.w = "sword"; L.climb.push(m); }
    SG.climbOn = climbOn; SG.head = head;
    // the trunk is on his right, or on his left
    SG.logRight = (m) => (m.hj % 2 === 1) === (P.dir > 0);
    // he leaves it, for whatever reason, where he is
    SG.off = function (m) { const L = m.lad; if (!L) return; const i = L.climb.indexOf(m); if (i >= 0) L.climb.splice(i, 1); m.lad = null; m.down = 0; if (m.guard) m.guard = 0; if (m.hi > 0.02) { m.air = 1; m.vy = 0; } };
    // one step of a man who hangs on it. want: 1 up, -1 down, 0 he stays. -> "over" | "foot" | null
    SG.hang = function (m, dt, want) {
      const L = m.lad; if (L.st === "fall") { SG.rung(L, m.hi, m); m.vx = m.vz = 0; m.sp = 0; return null; }
      if (m.ov > 0) {                                   // a leg over the edge, then the other
        m.ov = Math.min(1, m.ov + dt / 0.75); SG.rung(L, 0.9, AT); const k = ss(0, 1, m.ov); m.x = AT.x; m.z = AT.z + (P.zOf(-0.35) - AT.z) * k; m.y = AT.y + (P.top - AT.y) * k + 0.75 * Math.sin(k * PI); m.sp = 0.8; m.way += dt * 0.5;
        if (m.ov < 1) return null; SG.off(m); m.air = 0; m.top = 1; m.y = P.top; m.ov = 0; return "over";
      }
      let v = 0; if (want > 0) { v = 1.0 * (1 - 0.35 * m.fat); for (const q of L.climb) if (q !== m && q.hi > m.hi && q.hi - m.hi < 1.35 / P.LEN) v = 0; } else if (want < 0) { v = -1.3; for (const q of L.climb) if (q !== m && q.hi >= 0 && q.hi < m.hi && m.hi - q.hi < 1.35 / P.LEN) v = 0; }
      m.hi += v * dt / P.LEN; m.way += v * dt; m.sp = Math.abs(v); m.vx = m.vz = 0; m.yaw = turn(m.yaw, P.yawIn, 8 * dt); if (v) m.fat = Math.min(1, m.fat + 0.018 * dt);
      SG.rung(L, cl(m.hi, 0, 0.92), m); if (m.hi >= 0.9) { m.hi = 0.9; m.ov = 0.001; } if (m.hi <= 0 && want < 0) { m.hi = 0; SG.off(m); m.y = SG.floor(m); return "foot"; } return null;
    };
    SG.climb = function (m, dt) {
      const L = m.lad; if (!L || L.st !== "up" && L.st !== "fall") { if (L) SG.off(m); m.st = SG.wake(m); return null; }
      if (m.hi < 0) {                                    // to its foot first
        const fb = -P.half - P.FO - 0.3, d = Math.hypot(L.x - m.x, P.b(m.z) - fb); if (m.u && (m.u.rout || !GO[m.u.order.k])) { SG.off(m); m.st = m.u.rout ? "rout" : "form"; return null; }
        if (d < 0.55 && L.st === "up") { m.hi = 0; return null; } G.x = L.x; G.z = P.zOf(fb); G.max = m.K.run * 0.85; G.face = Math.atan2(G.x - m.x, G.z - m.z); G.look = 0; return G;
      }
      const f = m.down || m.hi < 0.7 ? null : head(L), stuck = f && m.hi >= 0.78 && !m.ov;
      if (m.u && m.u.rout && !m.ov) m.down = 1;
      m.guard = stuck ? 1 : -1;                         // both hands on the rungs, until he can get the board up over the edge
      if (stuck) {                                      // somebody stands where he wants to stand
        m.wait += dt; m.cool -= dt; m.yaw = turn(m.yaw, Math.atan2(f.x - m.x, f.z - m.z), 6 * dt); m.sp = 0; m.vx = m.vz = 0; SG.rung(L, m.hi, m); if (!m.act && m.cool <= 0) { act(m, "aThrust", { foe: f, y: 0.55 + 0.6 * R() }); m.cool = rr(0.9, 1.7); }
        if (m.wait > 2.6 + 3.2 * (1 - m.skill) + 2 * m.fat) { m.wait = 0; f.vz += P.dir * 3.0; f.fat = Math.min(1, f.fat + 0.08); if (!f.act && f !== B.you) act(f, "aReel"); m.hi = 0.89; }          // board first, and his weight behind it
        return null;
      }
      const r = SG.hang(m, dt, m.down ? -1 : 1);
      if (r === "over") { m.st = B.phase === "after" ? "seek" : "siege"; if (B.phase === "after") m.duty = { k: "cheer", t: 3 }; m.guard = 0; m.cool = 0.3; SG.over++; ev("over", m.x, m.z, m.i, SG.over); for (const u of units) if (u.s === D && SG.over < 7) u.mor -= 0.022; else if (u.s === A) u.mor = Math.min(1, u.mor + 0.012); }
      else if (r === "foot") { m.guard = 0; m.st = B.phase === "after" ? "seek" : SG.wake(m); if (m.st === "seek") m.duty = { k: "rest", x: m.x, z: m.z, how: "sit" }; }
      return null;
    };
    // falling through the air, on his back or not. -> true when he is down
    SG.drop = function (m, dt) {
      m.vy = (m.vy || 0) - 9.81 * dt; m.y += m.vy * dt; const g = SG.floor(m); if (m.y > g) return false; const v = -m.vy; m.y = g; m.air = 0; m.vy = 0; ev("bodyfall", m.x, m.z, v);
      if (v > 4 && alive(m)) { m.hp -= (v - 3) * 9; if (m === B.you) { ev("youhit", m.x, m.z, v * 5); if (m.hp <= 0) api.fall(m, null, 0, -P.dir, "crush"); } else if (m.hp <= 0 && m.st === "stun") { m.st = "dead"; B.sides[m.s].dead++; } } return true;
    };

    // ---------------------------------------------------------- the trunk
    const RX = 0.62, RZ = [1.75, 0.6, -0.55, -1.7];
    function ramSlot(j) { const r = SG.ram; AT.x = r.x + (j % 2 ? RX : -RX); AT.z = P.zOf(r.b + r.off + RZ[j >> 1]); return AT; }
    function stepRam(dt) {
      const r = SG.ram; if (!r || r.st === "done") return; r.t += dt; let n = 0; for (let j = 0; j < 8; j++) { const m = r.crew[j]; if (m && (m.st !== "haul" || m.haul !== r)) r.crew[j] = null; else if (m && m.glue) n++; } r.n = n;
      if (r.u.rout || !r.u.men.length) r.u = units.find((u) => u.s === A && !u.rout && u.men.length > 5 && !u.K.loose) || r.u;
      const u = r.u, go = GO[u.order.k] && !u.rout && B.phase === "fight"; r.staff -= dt; if (r.staff <= 0 && B.phase === "fight" && !u.rout && !P.open) { r.staff = 0.45; const j = r.crew.indexOf(null); if (j >= 0) crewman(j); }
      const w0 = r.b + r.off, near = P.b(u.z) > -22, home = -P.half - 4.35; let gb = go && near ? home : Math.min(home, P.b(u.z) + 5.5), gx = go && near ? P.gx : u.x;
      if (P.open && r.st !== "aside") { r.st = "aside"; r.t = 0; }
      if (r.st === "aside") { r.off *= Math.exp(-4 * dt); gb = -11; gx = P.gx - 6.2; if (r.t > 5 || n < 3 || Math.hypot(gx - r.x, gb - r.b) < 0.5) { r.st = "done"; for (const m of r.crew.slice()) release(m); ev("thud", r.x, P.zOf(r.b)); return; } }
      if (r.st === "swing" && (!go || Math.abs(r.b - home) > 0.3)) { r.st = "carry"; r.off = 0; }
      if (r.st !== "swing") { const dx = gx - r.x, db = gb - r.b, d = Math.hypot(dx, db), v = n >= 4 ? 1.35 * (0.45 + 0.55 * n / 8) * (go && near ? 1.15 : 1) : 0; if (d > 0.12) { const s = Math.min(d, v * dt); r.x += dx / d * s; r.b += db / d * s; } else if (go && near && n >= 3 && r.st !== "aside") { r.st = "swing"; r.t = 0; r.hit = false; } }
      else {
        const T = 2.5, k = Math.min(1, r.t / T); if (n < 3) r.t = Math.min(r.t, 0.05); r.t -= dt * 0.35 * (1 - n / 8);
        r.off = -1.15 * ss(0.04, 0.55, k) + 2.0 * ss(0.56, 0.72, k) - 0.85 * ss(0.76, 1, k);
        if (k >= 0.715 && !r.hit) { r.hit = true; r.hits++; gate.hp -= 8 * Math.pow(n / 8, 0.8); gate.jolt = 1; ev("ram", P.gx, P.zOf(-P.half), Math.max(0, gate.hp)); if (gate.hp <= 0) SG.openGate("ram"); }
        if (k >= 1) { r.t = 0; r.hit = false; r.off = 0; }
      }
      r.dv = r.b + r.off - w0; r.way += r.dv;
    }
    SG.openGate = function (how) { if (gate.open) return; gate.open = P.open = true; gate.how = how; gate.t = 0; ev("gate", P.gx, P.zOf(0), how); for (const u of units) if (u.s === D) u.mor -= 0.10; else u.mor = Math.min(1, u.mor + 0.12); B.why[D] = B.why[D] || "gate"; };
    // hands on the bar behind the doors, k seconds of one man's strength
    SG.lift = function (k) { gate.bar += k; if (gate.bar >= 3.2) SG.openGate("bar"); };

    // where a man who carries has to be
    SG.haul = function (m, f, dist, dt) {
      const h = m.haul; if (!h || f && dist < 1.9 && !(h === SG.ram && m.glue)) { release(m); return null; }
      if (h === SG.ram) {
        const p = ramSlot(m.hj), d = Math.hypot(p.x - m.x, p.z - m.z);
        if (m.glue || d < 0.28) { m.glue = 1; const s = Math.hypot(p.x - m.x, p.z - m.z); m.vx = dt > 0 ? (p.x - m.x) / dt : 0; m.vz = dt > 0 ? (p.z - m.z) / dt : 0; m.x = p.x; m.z = p.z; m.y = SG.floor(m); m.sp = dt > 0 ? s / dt : 0; m.way += h.dv || 0; m.yaw = turn(m.yaw, P.yawIn, 5 * dt); m.fat = cl(m.fat + dt * (h.st === "swing" ? 0.010 : 0.004), 0, 1); return "set"; }
        G.x = p.x; G.z = p.z; G.max = m.K.run * 0.9; G.face = d > 1 ? Math.atan2(p.x - m.x, p.z - m.z) : P.yawIn; G.look = 0; return G;
      }
      const L = h, u = L.u, go = GO[u.order.k] && !u.rout, near = P.b(u.z) > -24, foot = -P.half - P.FO; G.max = m.K.pace * 1.35; G.look = 0;
      if (L.st === "lie") { const e = end(L, m.hj); G.x = e.x; G.z = e.z; G.max = m.K.run * 0.8; }
      else if (L.st === "carry") {
        if (!m.hj) { if (go && near) { G.x = L.x; G.z = P.zOf(foot - 0.5); G.max = m.K.run * (L.a[1] && Math.hypot(L.a[1].x - m.x, L.a[1].z - m.z) > 4.3 ? 0.35 : 0.72); } else { const s = Math.sin(u.yaw), c = Math.cos(u.yaw), o = L.o * P.dir; G.x = u.x + c * o + s * 6.2; G.z = u.z - s * o + c * 6.2; G.max = m.K.pace * 1.6; } }
        else { const q = L.a[0]; if (!q) { G.x = m.x; G.z = m.z; } else { const dx = m.x - q.x, dz = m.z - q.z, d = Math.hypot(dx, dz) || 1; G.x = q.x + dx / d * 3.6; G.z = q.z + dz / d * 3.6; G.max = m.K.run * 0.9; const a = Math.atan2(-dx, -dz); G.face = a; if (d > 2.5) return G; } }
      } else if (L.st === "raise") { const k = L.k || 0; G.x = L.x + (m.hj ? -0.34 : 0.34); G.z = P.zOf(m.hj ? foot - 0.8 - 3.2 * (1 - k) : foot - 0.45); G.max = 1.6; G.face = P.yawIn; return G; }
      else if (L.st === "up") { if (m.hj) { release(m); return null; } G.x = L.x + 0.42; G.z = P.zOf(foot - 0.35); G.max = 1.2; G.face = P.yawIn; m.pose = "hold"; return G; }          // he keeps its foot where it is
      else { G.x = L.x; G.z = P.zOf(foot - 3); G.max = 2; }
      G.face = Math.hypot(G.x - m.x, G.z - m.z) > 0.4 ? Math.atan2(G.x - m.x, G.z - m.z) : P.yawIn; return G;
    };

    // ---------------------------------------------------------- bodies of men
    SG.unit = function (u, dt) {
      let n = 0, live = 0, x = 0, z = 0, lag = 0, con = 0; for (const m of u.men) { if (!fights(m)) continue; live++; x += m.x; z += m.z; if (m.st === "form") { n++; const p = slot(u, m); lag += Math.min(6, Math.hypot(p.x - m.x, p.z - m.z)); } const f = m.foe; if (f && fights(f) && Math.hypot(f.x - m.x, f.z - m.z) < 2.4) con++; }
      u.live = live; u.lag = n ? lag / n : 0; u.contact = con; u.push = 0; u.v = 0; if (live) { u.cx = x / live; u.cz = z / live; } if (u.s === D) { keepWall(u, dt); return; }
      const O = u.order, k = O.k, K = u.K, b = P.b(u.z), go = GO[k]; let gx = u.x, gz = u.z, gy = P.yawIn, sp = 0; u.run = false;
      if (go) { gx = u.px; gz = P.zOf(K.loose ? -16.5 : u.job === "ram" ? -12.5 : -10); const d = Math.hypot(gx - u.x, gz - u.z); if (d > 0.4) { sp = k === "charge" && b > -30 && !K.slow ? K.run * 0.8 : K.pace * 1.15; u.run = sp > 2.5; } u.at = d < 2.5; }
      else { u.at = false; if (k === "back") { gx = O.x; gz = O.z; sp = K.pace * 1.1; if (Math.hypot(gx - u.x, gz - u.z) < 1) { O.k = "hold"; } } else if (k === "follow" && O.data) { const p = O.data, s = Math.sin(p.yaw), c = Math.cos(p.yaw); gx = p.x + c * O.a + s * O.b; gz = p.z - s * O.a + c * O.b; if (P.b(gz) > -5) gz = P.zOf(-5); gy = p.yaw; const d = Math.hypot(gx - u.x, gz - u.z); sp = d > 9 ? K.run * 0.8 : d > 1.2 ? K.pace * 1.15 : 0; u.run = d > 9; } }
      const dx = gx - u.x, dz = gz - u.z, d = Math.hypot(dx, dz), slack = cl(1.55 - u.lag * 0.62, 0.06, 1); u.yaw = turn(u.yaw, gy, 0.5 * dt); u.v = sp && d > 0.3 ? sp * slack : 0; if (u.v) { const s = Math.min(d, u.v * dt); u.x += dx / d * s; u.z += dz / d * s; }
      u.ord += ((u.run ? 0.6 : 0.92) - u.ord) * dt * 0.4; u.roof = b > -25 && !u.run && !K.loose;          // boards up over their heads: what comes now comes from above
      for (const m of u.men) if (m.st === "form" && m.jav > 0 && !m.act && m.cool <= 0 && !m.foe) { const t = mark(m); m.cool = t ? rr(2.4, 4.6) * (K.loose ? 0.8 : 1.6) : 0.8; if (t) { act(m, "aCast", { foe: t }); if (R() < 0.6) t.warnAt = B.t + 0.5; } }
      // no javelins left: there are stones enough lying about, the watch sees to that. It keeps the heads down up there
      if (go && b > -20 && !P.open) for (const m of u.men) if (m.st === "form" && m.jav <= 0 && !m.bear && !m.act && m.w !== "pike" && (m.cool -= dt * 0.5) <= 0 && !m.foe) { const t = mark(m); m.cool = rr(1.6, 3.6); if (t) { act(m, "aCast", { foe: t, stone: 1 }); if (R() < 0.45) t.warnAt = B.t + 0.55; } }
      // the gate is open: in, whoever stands nearest first
      if (go && P.open) { u.rel = (u.rel || 0) - dt; if (u.rel <= 0) { u.rel = 0.16; let q = null, bd = 1e9; for (const m of u.men) if (m.st === "form" && (m.jav <= 0 || !K.loose || B.t % 3 < 0.2)) { const e = Math.hypot(m.x - P.gx, m.z - P.zOf(-4)); if (e < bd) { bd = e; q = m; } } if (q) { q.st = "siege"; if (q.w === "pike" || q.w === "javelin" && !K.loose) q.w = "sword"; if (q.bear === "horn") q.bear = null; } } }
      else if (!go) for (const m of u.men) if (m.st === "siege" && zone(m) === 0) m.st = "form";
    };
    // somebody to throw at, up there
    function mark(m) { let best = null, bd = 23; for (const q of around(m.x, P.zOf(-0.5), 15)) if (q.s === D && q.top && fights(q)) { const d = Math.hypot(q.x - m.x, q.z - m.z) + (q.warn > 0 ? 6 : 0) + R() * 3; if (d < bd) { bd = d; best = q; } } return best; }

    // ---------------------------------------------------------- the watch
    function keepWall(u, dt) {
      const k = u.order.k; if (u.said !== k) {
        u.said = k; const i0 = (u.i % 3) * 8;
        if (k === "back") u.men.forEach((m, i) => { m.post = { x: P.gx + ((i + i0) % 9 - 4) * 1.15, b: 11 + (((i + i0) / 9) | 0) * 1.3, lv: 0 }; m.task = null; });
        else if (k !== "follow") u.men.forEach((m) => { m.post = (k === "advance" || k === "charge") && m.post0 && !m.post0.lv ? { x: P.gap(P.gx + (R() * 2 - 1) * 16), b: -0.5, lv: 1 } : m.post0 || m.post; });
      }
      if (k === "follow" && u.order.data) { u.fol = (u.fol || 0) - dt; if (u.fol <= 0) { u.fol = 1; const y = B.you, up = y && y.top, yb = y ? P.b(y.z) : 0; u.men.forEach((m, i) => { const q = (i + 1) / 2 | 0, s = i % 2 ? 1 : -1; m.post = up ? { x: P.gap(y.x + s * q * 1.6), b: -0.5, lv: 1 } : { x: y.x + s * (q % 5) * 1.1, b: Math.max(3, yb + 1 + ((q / 5) | 0) * 1.2), lv: 0 }; }); } }
    }
    // the edge has thinned, or the gate is gone: men are sent
    function shift() {
      let up = 0; const need = []; for (const m of men) if (m.s === D && fights(m) && m.post && m.post.lv) up++;
      for (const L of SG.ladders) if ((L.st === "up" || L.st === "raise") && L.def < 2) need.push(L);
      const from = men.filter((m) => m.s === D && fights(m) && m.post && !m.post.lv && !m.foe && m.u && m.u.order.k !== "back" && m.u.order.k !== "follow" && !m.cap);
      if (from.length && !P.open && (need.length || up < SG.wall0 * 0.55)) { const x = need.length ? need[(R() * need.length) | 0].x : P.gx + (R() * 2 - 1) * 14; from.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)); from[0].post = { x: P.gap(x), b: -0.5, lv: 1 }; }
      if (P.open && !SG.sent) { SG.sent = 1; for (const m of men) if (m.s === D && fights(m) && m.top && Math.abs(m.x - P.gx) < 18 && R() < 0.55 && m.u && m.u.order.k !== "follow") { m.post = { x: P.gx + (R() * 2 - 1) * 5, b: 6 + R() * 3, lv: 0 }; m.task = null; } }
    }
    // stones, and what else he has, at those below
    function throwDown(m) {
      let best = null, bs = 1e9;
      if (m.stones > 0) for (const q of around(m.x, P.zOf(-3.2), 3.6)) if (q.s === A && !q.top && fights(q) && P.b(q.z) < -P.half && !(q.lad && q.hi > 0.6)) { const s = Math.abs(q.x - m.x) + (q.haul ? -1.4 : 0) + (q.lad ? -1.0 : 0) + (q.roof ? 0.8 : 0) + R(); if (s < bs) { bs = s; best = q; } }
      if (best) { m.stones--; act(m, "aHeave", { foe: best, tx: best.x, tz: best.z }); if (best.shield && R() < 0.5) best.warnAt = B.t + 0.35; return rr(3.0, 5.2); }
      if (m.jav <= 0) return 0.7; let bd = 25; for (let i = 0; i < 9; i++) { const q = men[(R() * men.length) | 0]; if (q.s === A && fights(q) && !q.top && P.b(q.z) < 0) { const d = Math.hypot(q.x - m.x, q.z - m.z); if (d < bd && d > 3) { bd = d; best = q; } } }
      if (!best) return 0.6; act(m, "aCast", { foe: best }); return rr(2.8, 5);
    }
    SG.heave = function (m, foe) { const x = foe || m.act && m.act.x && m.act.x.foe, a = m.act && m.act.x; const tx = x && alive(x) ? x.x + x.vx * 0.6 : a ? a.tx : m.x, tz = x && alive(x) ? x.z + x.vz * 0.6 : a ? a.tz : P.zOf(-3); const p = loose(m, tx, tz, 1.5, 5.6, 0.55, 2.05); if (p) p.stone = 1; };

    /* WHAT A MAN DOES WHO IS NOT IN THE RANKS. f: whoever is within reach of
       his eyes and can be got at, dist: how far. */
    SG.steer = function (m, f, dist, dt) {
      const K = m.K, def = m.s === D, post = m.post; m.pose = null;
      if (f && (!def || !post || dist < 3 || Math.hypot(m.x - post.x, P.b(m.z) - post.b) < (P.open || SG.over ? 13 : 6))) {
        let want = (m.w === "spear" ? 2.0 : 1.25) * 0.86; const ux = (m.x - f.x) / (dist || 1), uz = (m.z - f.z) / (dist || 1); if (f.lad) { G.x = f.x + (m.i % 2 ? 0.25 : -0.25); G.z = P.zOf(-0.36); } else { G.x = f.x + ux * want; G.z = f.z + uz * want; }
        G.max = dist > 3.2 ? K.run * 0.72 : 1.7; G.face = Math.atan2(f.x - m.x, f.z - m.z); G.look = 1; return G;
      }
      if (!def) return storm(m, dt);
      m.think = (m.think || 0) - dt; if (m.think <= 0) {
        m.think = rr(0.3, 0.55); const was = m.task; m.task = null; if (post && post.lv && m.top) { let bd = 14; for (const L of SG.ladders) { if (L.st !== "up" && !(L.st === "raise" && L.k > 0.55)) continue; const d = Math.abs(L.x - m.x) - (L === was ? 4 : 0) + L.climb.length * -0.8; if (d < bd && (L === was || L.def < (L.climb.length > 1 ? 3 : 2))) { bd = d; m.task = L; } } } if (m.task && m.task !== was) m.task.def++;
      }
      const L = m.task; if (L && m.top) {
        const x = L.x + (m.i % 2 ? 0.27 : -0.27); to(m, x, -0.40, 1, K.run * 0.7); if (Math.hypot(x - m.x, P.b(m.z) + 0.40) < 0.35) { G.face = P.yawOut; if (L.st === "up" && !L.climb.some((q) => q.hi > 0.66)) m.pose = "shove"; } return G;
      }
      if (!post) { G.x = m.x; G.z = m.z; G.max = 1; G.face = P.yawOut; G.look = 0; return G; }
      const hide = m.top && m.warn > 0 && post.lv, x = hide ? P.cover(post.x) : post.x, d = Math.hypot(x - m.x, P.b(m.z) - post.b); to(m, x, post.b, post.lv, d > 4 ? K.run * 0.7 : K.pace);
      if (d < 0.6 && !!m.top === !!post.lv) { G.face = P.yawOut; if (post.lv && !hide && !m.act && m.cool <= 0) m.cool = throwDown(m); } return G;
    };
    // over the wall or through the gate: whoever is nearest, and always the gate
    function storm(m, dt) {
      const K = m.K, z = zone(m); if (z === 0 && !P.open) { m.st = "form"; }
      m.think = (m.think || 0) - dt; if (m.think <= 0 || m.mk && !fights(m.mk)) { m.think = rr(0.7, 1.1); let bd = z === 2 && !P.open ? 13 : 34; m.mk = null; for (const q of men) if (q.s === D && fights(q)) { const qz = zone(q); if (z === 2 && !P.open && qz !== 2 || z === 1 && qz === 2 && P.open === false) continue; const d = Math.hypot(q.x - m.x, q.z - m.z) + (qz !== z ? 16 : 0); if (d < bd) { bd = d; m.mk = q; } } }
      const q = m.mk; if (q) return to(m, q.x, P.b(q.z), q.top ? 1 : 0, K.run * 0.75);
      if (!P.open) {                                    // nobody in his way: down, and the bar off its hooks
        const x = P.gx + (m.i % 2 ? 0.7 : -0.7), b = P.half + 0.62; to(m, x, b, 0, K.run * 0.7); if (z === 1 && Math.hypot(x - m.x, P.b(m.z) - b) < 0.6) { m.pose = "shove"; G.face = P.yawOut; SG.lift(dt); } return G;
      }
      return to(m, P.gx + m.jx * 7, 15 + m.jz * 5, 0, K.pace * 1.5);
    }

    // ---------------------------------------------------------- away
    // where he runs. -> null: just home, there is nothing in his way
    SG.flee = function (m) {
      const z = zone(m), b = P.b(m.z);
      if (m.s === D) { if (z === 2) return to(m, P.gx, 14, 0, 4); if (z === 1 && b < 30) return to(m, P.gx + m.jx * 3.4, b < 4 ? 8 : b + 8, 0, 4); if (z === 0) return P.open ? to(m, P.gx, 8, 0, 4) : null; if (b > 62) { m.st = "gone"; B.sides[m.s].fled++; if (m.u) api.leaveRanks(m); } return null; }
      if (z === 0) return null; if (P.open) return to(m, P.gx, -8, 0, 4);
      if (z === 2) { let L = null, bd = 14; for (const q of SG.ladders) if (q.st === "up") { const d = Math.abs(q.x - m.x); if (d < bd) { bd = d; L = q; } } if (L) { to(m, L.x, -0.6, 1, 4); if (bd < 0.4 && b < 0) { m.top = 0; climbOn(m, L); m.hi = 0.88; m.down = 1; } return G; } }
      yieldTo(m); return G;
    };

    // ---------------------------------------------------------- you, at this wall
    SG.offer = function (m) {
      const z = zone(m), b = P.b(m.z);
      if (m.lad || m.air) return null;
      for (const L of SG.ladders) { if (L.st !== "up") continue; const d = Math.abs(L.x - m.x); if (m.s === A && z === 0 && d < 0.95 && Math.abs(b + P.half + P.FO + 0.3) < 1.1) return { k: "climb", w: "CLIMB", o: L }; if (m.s === D && z === 2 && d < 1.1 && b < 0.4) return { k: "push", w: "PUSH LADDER", o: L }; }
      if (m.s === A && z === 1 && !P.open && Math.abs(m.x - P.gx) < 1.9 && b < P.half + 1.7) return { k: "bar", w: "LIFT THE BAR" };
      if (m.s === D && z === 2 && b < 0.3) { let t = null, bd = 3.4; for (const q of around(m.x, P.zOf(-3), 3.6)) if (q.s === A && !q.top && fights(q)) { const d = Math.abs(q.x - m.x) + Math.max(0, -P.b(q.z) - 5); if (d < bd) { bd = d; t = q; } } if (t) return { k: "stone", w: "DROP STONE", o: t }; }
      return null;
    };
    SG.use = function (m, q) { if (q.k === "climb") { if (q.o.st === "up" && q.o.climb.every((c) => c.hi < 0 || c.hi > 0.2)) climbOn(m, q.o); } else if (q.k === "push") { if (q.o.st === "up" && !q.o.climb.some((c) => c.hi > 0.7)) q.o.push += Math.max(0.10, 0.42 - 0.07 * q.o.climb.length); } else if (q.k === "bar") SG.lift(1.1); else if (q.k === "stone") SG.heave(m, q.o); };

    // ---------------------------------------------------------- the one who gives the orders there
    SG.think = function (SD) {
      const mine = units.filter((u) => u.s === SD.i && u.men.length && !u.rout); if (!mine.length || SD.i === D) return; const at = SD.gen && fights(SD.gen) ? SD.gen : (mine.find((u) => u.cap && fights(u.cap)) || mine[0]).men[0]; if (!at) return;
      const say = (k) => B.order(SD.i, k, "all", { x: at.x, z: at.z, m: at });
      if (!SD.stage) { SD.stage = 1; say("advance"); } else if (P.open && SD.stage < 3) { SD.stage = 3; say("charge"); } else if (B.t > (SD.again || 12)) { SD.again = B.t + 12; for (const u of mine) if (!GO[u.order.k]) api.take(u, P.open ? "charge" : "advance"); }
    };

    SG.step = function (dt) {
      gate.t += dt; gate.jolt = Math.max(0, gate.jolt - dt * 2.6); for (const L of SG.ladders) L.def = 0; for (const m of men) { if (m.task && (!fights(m) || !m.top)) m.task = null; if (m.task) m.task.def++; m.roof = m.st === "form" && m.shield && m.u && m.u.roof && !m.act ? 1 : 0; }
      for (const L of SG.ladders) stepLadder(L, dt); stepRam(dt); SG.sh = (SG.sh || 2) - dt; if (SG.sh <= 0 && B.phase === "fight") { SG.sh = 1.4; shift(); }
    };
    return SG;
  };
  if (typeof module !== "undefined" && module.exports) module.exports = SI;
})(typeof window !== "undefined" ? window : globalThis);
