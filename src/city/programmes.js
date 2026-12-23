/* ============================================================
   city/programmes.js: WHAT ELSE IS ON (the first four: city/channels.js).

     5  TOUCHLINE     football between the countries, a match every hour from noon
                      to midnight. Who plays whom, and how it ends, is settled by the
                      day and the hour and not by who looks: switch over, come back,
                      and it stands as it would have. Two that are at war do not play
     6  SILVER HOUR   the old silent films, all night and all day
     7  SHOPFRONT     the shops as they stand in the towns: what they really have on
                      the shelf, at what it really costs. "Find shop" puts the one
                      that is on into his map

   Painted as every channel is: a generator that stops every few shapes, on the
   canvas of city/television.js. Nothing here ticks: a match goes on by the clock.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, TV = CBZ && CBZ.tv;
  if (!TV || !TV.kit) return;
  const K = TV.kit, W = K.W, H = K.H, C = K.COND, safe = K.safe, PI2 = 6.2832;
  const Air = function () { return CBZ.aerial; }, News = function () { return CBZ.news; }, F = function () { return CBZ.frontier && CBZ.frontier.places ? CBZ.frontier : null; };
  const day = function () { return safe(function () { return CBZ.dayCount() | 0; }, 0); };
  // the same number for the same question, on every machine
  function hash(a, b, c) { let h = 2166136261 ^ (a | 0); h = Math.imul(h ^ (h >>> 13), 1274126177) ^ Math.imul((b | 0) + 7, 374761393); h = Math.imul(h ^ (h >>> 15), 668265263) ^ Math.imul((c | 0) + 3, 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  const seed = function (s) { let h = 0; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h; };
  const lerp = function (a, b, k) { return a + (b - a) * k; }, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  /* ========================================================================
     5. TOUCHLINE
     ======================================================================== */
  const NAMES = ["Okoro", "Marsh", "Vidal", "Lind", "Petrov", "Sato", "Bell", "Moreau", "Costa", "Hale", "Ferreira", "Novak", "Ames", "Quint", "Darrow", "Imani", "Rusk", "Teller"];
  const CLOTH = ["#b1202f", "#1f4fa3", "#f4f1e8", "#1d6b3a", "#e2b22f", "#16181c", "#e8721c", "#0f7f86", "#6e1a2c", "#6aa6da"], LUM = function (h) { return parseInt(h.slice(1, 3), 16) * 0.3 + parseInt(h.slice(3, 5), 16) * 0.59 + parseInt(h.slice(5, 7), 16) * 0.11; };
  const BASE = [[-48, 0], [-31, -22], [-34, -8], [-34, 8], [-31, 22], [-12, -22], [-15, -7], [-15, 7], [-12, 22], [5, -8], [8, 9]];
  let CLUBS = null, clubsAt = -99;
  function clubs() {
    if (CLUBS && CBZ.now - clubsAt < 60000 && CBZ.now >= clubsAt) return CLUBS; clubsAt = CBZ.now || 0; const f = F(), seen = {}, L = [];
    const P = Air() ? Air().places() : []; for (let i = 0; i < P.length && L.length < 16; i++) { const n = P[i].name; if (!n || seen[n]) continue; seen[n] = 1; const id = f && f.townId ? f.townId(i) : null, s = seed(n); let col = id && CBZ.flags && CBZ.flags.designFor ? safe(function () { return CBZ.flags.designFor(id).colors.filter(function (q) { return /^#[0-9a-f]{6}$/i.test(q); }); }, null) : null; if (!col || !col.length) col = [CLOTH[Math.floor(hash(s, 1, 1) * CLOTH.length)]]; L.push({ n: n, id: id, s: 0.7 + hash(s, 2, 2) * 0.7, a: col[0], b: col[1] || (LUM(col[0]) > 120 ? "#16181c" : "#f4f1e8"), k: s }); }
    return (CLUBS = L);
  }
  const feud = function (a, b) { return !!(a.id && b.id) && safe(function () { return News().world.wars().some(function (w) { return w.sides.indexOf(a.id) >= 0 && w.sides.indexOf(b.id) >= 0; }); }, false); };
  const PLAYED = new Map();
  /* the match of an hour: who, and when each goal falls */
  function match(slot) {
    const old = PLAYED.get(slot); if (old) return old; const T = clubs(), n = T.length; if (n < 2) return null; let a = null, b = null, off = null;
    for (let k = 0; k < 6; k++) { const i = Math.floor(hash(slot, 11, k) * n), j = (i + 1 + Math.floor(hash(slot, 12, k) * (n - 1))) % n; a = T[i]; b = T[j]; if (!feud(a, b)) break; if (!off) off = [a.n, b.n]; if (k === 5) return null; }
    const goals = []; for (const s of [0, 1]) { const me = s ? b : a, it = s ? a : b, m = 1.35 * me.s / it.s * (s ? 0.9 : 1.1); let p = Math.exp(-m), u = hash(slot, 13, s), g = 0, q = p; while (u > q && g < 6) { g++; p *= m / g; q += p; } for (let i = 0; i < g; i++) goals.push({ m: 3 + Math.floor(hash(slot, 14 + s, i) * 86), s: s, by: NAMES[Math.floor(hash(me.k, 15, Math.floor(hash(slot, 16 + s, i) * 5)) * NAMES.length)] }); }
    goals.sort(function (p, q) { return p.m - q.m; });
    // (one takes a moment to fall and to be danced about, and the whistle does not wait: seven minutes from one to the next, the last of a half in time)
    const out = []; for (const half of [0, 1]) { const L = goals.filter(function (q) { return (q.m >= 45) === !!half; }).slice(0, 5), a0 = half ? 49 : 4, z0 = half ? 83 : 38; for (let i = L.length - 1; i >= 0; i--) L[i].m = Math.min(L[i].m, z0 - 7 * (L.length - 1 - i)); for (let i = 0; i < L.length; i++) L[i].m = Math.max(L[i].m, i ? L[i - 1].m + 7 : a0); out.push.apply(out, L); }
    const M = { slot: slot, t: [a, b], g: out, off: off };
    PLAYED.set(slot, M); if (PLAYED.size > 90) PLAYED.delete(PLAYED.keys().next().value); return M;
  }
  const score = function (M, m) { const r = [0, 0]; for (const g of M.g) if (g.m <= m) r[g.s]++; return r; };
  // how they stand: the last fifty matches
  function table(slot) {
    const T = {}; let n = 0; for (let s = slot - 1; s > slot - 110 && n < 50; s--) { if (((s % 24) + 24) % 24 < 12) continue; const M = match(s); n++; if (!M) continue; const r = score(M, 99); for (const k of [0, 1]) { const q = T[M.t[k].n] || (T[M.t[k].n] = { n: M.t[k].n, a: M.t[k].a, p: 0, w: 0, f: 0, pts: 0 }), d = r[k] - r[1 - k]; q.p++; q.f += d; if (d > 0) q.w++; q.pts += d > 0 ? 3 : d ? 0 : 1; } }
    return Object.keys(T).map(function (k) { return T[k]; }).sort(function (a, b) { return b.pts - a.pts || b.f - a.f; });
  }
  // where the clock of the hour stands: { p: "up" | "play" | "half" | "end", m: minute }
  function when(hour) { const f = hour - Math.floor(hour); return f < 0.02 ? { p: "up", m: 0 } : f < 0.46 ? { p: "play", m: (f - 0.02) / 0.44 * 45 } : f < 0.54 ? { p: "half", m: 45 } : f < 0.94 ? { p: "play", m: 45 + (f - 0.54) / 0.4 * 45 } : { p: "end", m: 90 }; }

  /* THE PLAY. Eleven a side hold their shape round the ball, the one who has it runs
     and passes, the nearest of the others goes for him. When the hour says that a goal
     falls, the ball finds the man who scores it. */
  let G = null; const rnd = Math.random;
  const way = function (t) { return (t ? -1 : 1) * (G.second ? -1 : 1); };
  function lineUp(first) { for (const p of G.P) { const d = way(p.t), b = BASE[p.i]; p.x = d * Math.min(-1.5, b[0] * 0.9); p.z = b[1] * 0.9; } const s = first * 11 + 9; G.P[s].x = 0; G.P[s].z = 0.4; G.b = { m: "held", i: s, x: 0, z: 0, y: 0, t: 0.8 }; }
  function begin(M, w) { G = { M: M, second: w.m >= 45, P: [], n: 0, got: M.g.filter(function (q) { return q.m <= w.m; }).length, cx: 0, goal: null, cel: 0 }; for (let t = 0; t < 2; t++) for (let i = 0; i < 11; i++) G.P.push({ t: t, i: i, x: 0, z: 0, vx: 0, vz: 0, ph: rnd() * 6, sk: ["#e8b896", "#c08a5a", "#8a5a3a", "#5c3a26", "#d8a177"][Math.floor(hash(M.t[t].k, i, 5) * 5)], hr: ["#1a1410", "#4a3526", "#7a4a2e", "#c9a15a"][Math.floor(hash(M.t[t].k, i, 6) * 4)] }); lineUp(0); }
  function pass(from, to, T, h) { const b = G.b; G.b = { m: "air", x0: b.x, z0: b.z, x: b.x, z: b.z, y: 0, to: to, t: 0, T: T, h: h, by: from }; }
  function play(dt, m) {
    const b = G.b, P = G.P; G.n += dt;
    if (b.m === "net") { if ((b.t -= dt) <= 0) { G.cel = 0; G.goal = null; lineUp(1 - b.side); } }
    else if (b.m === "held") {
      const p = P[b.i], d = way(p.t), due = G.got < G.M.g.length && m >= G.M.g[G.got].m - 4 ? G.M.g[G.got] : null, goalX = d * 52; b.x = p.x + d * 0.5; b.z = p.z + 0.15; b.y = 0; b.t -= dt;
      if (due && p.t !== due.s) { if (b.t < 0.4) pass(b.i, due.s * 11 + 9 + (rnd() < 0.5 ? 1 : 0), 0.9, 2); }       // (lost in midfield)
      else if (due) { if (p.i < 9) { if (b.t < 0.5) pass(b.i, due.s * 11 + 9 + (rnd() < 0.5 ? 1 : 0), 0.8, 2.5); } else if (Math.abs(goalX - p.x) < 15 || m >= due.m + 5) { G.b = { m: "shot", x0: b.x, z0: b.z, x: b.x, z: b.z, y: 0, t: 0, T: 0.35 + Math.abs(goalX - p.x) / 45, x1: d * 53.4, z1: (rnd() < 0.5 ? -1 : 1) * (1.4 + rnd() * 1.6), h: 0.6 + rnd() * 1.4, goal: due, by: b.i }; } }
      else if (Math.abs(goalX - p.x) < 19 && b.t < 0.3 && rnd() < 0.5) G.b = { m: "shot", x0: b.x, z0: b.z, x: b.x, z: b.z, y: 0, t: 0, T: 0.7, x1: d * 48.6, z1: (rnd() - 0.5) * 5, h: 1.2, by: b.i };
      else if (b.t <= 0) { let to = -1, best = -1e9; for (let i = 0; i < 11; i++) { const k = p.t * 11 + i, q = P[k]; if (k === b.i || !i) continue; const l = Math.hypot(q.x - p.x, q.z - p.z), v = (q.x - p.x) * d * 0.7 - Math.abs(l - 15) * 0.8 + rnd() * 14; if (l > 4 && l < 36 && v > best) { best = v; to = k; } } if (to < 0) to = p.t * 11 + 6; const l = Math.hypot(P[to].x - p.x, P[to].z - p.z); pass(b.i, to, 0.25 + l / 21, l > 20 ? 3.5 : 0.3); }
    } else if (b.m === "air") {
      b.t += dt; const q = P[b.to], k = Math.min(1, b.t / b.T); b.x = lerp(b.x0, q.x, k); b.z = lerp(b.z0, q.z, k); b.y = 4 * b.h * k * (1 - k);
      if (k >= 1) { let who = b.to; const steal = G.got < G.M.g.length && m >= G.M.g[G.got].m - 4 ? 0 : 0.24; if (rnd() < steal) { let l = 9; for (let i = 0; i < 22; i++) if (P[i].t !== q.t && i % 11) { const e = Math.hypot(P[i].x - q.x, P[i].z - q.z); if (e < l) { l = e; who = i; } } } G.b = { m: "held", i: who, x: q.x, z: q.z, y: 0, t: 0.5 + rnd() * 1.4 }; }
    } else if (b.m === "shot") {
      b.t += dt; const k = Math.min(1, b.t / b.T); b.x = lerp(b.x0, b.x1, k); b.z = lerp(b.z0, b.z1, k); b.y = Math.sin(k * 1.9) * b.h;
      if (k >= 1) { if (b.goal) { G.got++; G.goal = b.goal; G.cel = 1; G.by = b.by; G.b = { m: "net", x: b.x1, z: b.z1, y: 0.1, t: 3.6, side: b.goal.s }; } else { const kp = (1 - P[b.by].t) * 11; P[kp].z = b.z1; G.b = { m: "held", i: kp, x: b.x1, z: b.z1, y: 0, t: 1.4 }; } }
    }
    const B = G.b; let near = [-1, -1], nl = [1e9, 1e9]; for (let i = 0; i < 22; i++) { if (!(i % 11)) continue; const p = P[i], l = Math.hypot(p.x - B.x, p.z - B.z); if (l < nl[p.t]) { nl[p.t] = l; near[p.t] = i; } }
    const has = B.m === "held" ? P[B.i].t : B.m === "air" ? P[B.to].t : -1;
    for (let i = 0; i < 22; i++) {
      const p = P[i], d = way(p.t), s = BASE[p.i]; let tx, tz, v = 5;
      if (!p.i) { tx = d * -50 + d * clamp(d * B.x + 52, 0, 30) * 0.12; tz = clamp(B.z * 0.18, -3, 3); v = 4; }
      else { tx = clamp(d * s[0] + B.x * 0.46 + (has === p.t ? d * 9 : d * -2), -47, 47); tz = clamp(s[1] * 0.92 + B.z * 0.26 + Math.sin(G.n * 0.5 + i * 2.1) * 2, -32, 32); }
      if (G.cel && B.m === "net") { const h = P[G.by]; if (p.t === h.t && p.i) { tx = h.x - d * 3 + Math.cos(i * 1.7) * 1.6; tz = h.z + 5 + Math.sin(i * 1.7) * 1.4; v = 6.5; } else { tx = p.x; tz = p.z; } }
      else if (B.m === "held" && B.i === i) { tx = d * 52; tz = p.z * 0.7; v = G.got < G.M.g.length && m >= G.M.g[G.got].m - 4 ? 9 : 5.6; }
      else if (B.m === "air" && B.to === i) { tx = p.x + d * 4; tz = p.z; v = 4; }
      else if (i === near[p.t] && has !== p.t && has >= 0) { tx = B.x; tz = B.z; v = 6; }
      const l = Math.hypot(tx - p.x, tz - p.z), k = l > 0.4 ? Math.min(v, l * 1.6) / l : 0; p.vx = lerp(p.vx, (tx - p.x) * k, Math.min(1, dt * 5)); p.vz = lerp(p.vz, (tz - p.z) * k, Math.min(1, dt * 5)); p.x += p.vx * dt; p.z += p.vz * dt; p.ph += Math.hypot(p.vx, p.vz) * dt * 1.9;
    }
    G.cx = lerp(G.cx, clamp(B.x * 0.86, -36, 36), Math.min(1, dt * 2.2));
  }

  // the lens in the stand: over the near line, looking across and down
  const CH = 21, CZ = 63, CA = Math.atan2(CH, CZ - 3), SN = Math.sin(CA), CS = Math.cos(CA), FL = 1010; let sx = 0, sy = 0, sk = 0;
  function pt(x, z, y) { const dz = CZ - z, up = (y || 0) - CH, d = dz * CS - up * SN; sk = FL / d; sx = W / 2 + (x - G.cx) * sk; sy = H * 0.5 - (up * CS + dz * SN) * sk; }
  function quad(c, x0, z0, x1, z1) { c.beginPath(); pt(x0, z0); c.moveTo(sx, sy); pt(x1, z0); c.lineTo(sx, sy); pt(x1, z1); c.lineTo(sx, sy); pt(x0, z1); c.lineTo(sx, sy); c.closePath(); c.fill(); }
  function path(c, L) { for (let i = 0; i < L.length; i++) { pt(L[i][0], L[i][1], L[i][2]); if (i) c.lineTo(sx, sy); else c.moveTo(sx, sy); } }
  function crowd(q, w, h) {
    q.fillStyle = "#1b1f27"; q.fillRect(0, 0, w, h); for (let r = 0; r * 9 < h; r++) for (let i = 0; i < w / 7; i++) { const v = hash(r, i, 77); if (v < 0.16) continue; const x = i * 7 + (r & 1) * 3.5, y = r * 9 + 5; q.fillStyle = ["#7c4b46", "#46597c", "#8b8778", "#3d4c40", "#a08a5c", "#5b5563"][Math.floor(hash(r, i, 78) * 6)]; q.fillRect(x - 2.6, y + 1, 5.2, 6); q.fillStyle = ["#c99a78", "#8a5f44", "#dcb596", "#5a3c2a"][Math.floor(hash(r, i, 79) * 4)]; q.beginPath(); q.arc(x, y, 2, 0, PI2); q.fill(); }
    const g = q.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(6,8,14,.78)"); g.addColorStop(1, "rgba(6,8,14,.16)"); q.fillStyle = g; q.fillRect(0, 0, w, h);
  }
  function man(c, p, T) {
    pt(p.x, p.z); const s = sk, x = sx, y = sy, v = Math.hypot(p.vx, p.vz), a = v > 0.5 ? Math.sin(p.ph * 3) * Math.min(1, v / 4) : 0, dir = p.vx < 0 ? -1 : 1, joy = G.cel && G.b.m === "net" && p.t === G.goal.s;
    c.fillStyle = "rgba(6,20,8,.34)"; c.beginPath(); c.ellipse(x + s * 0.45, y + s * 0.05, s * 0.6, s * 0.16, 0, 0, PI2); c.fill();
    c.lineCap = "round"; c.lineWidth = s * 0.19; c.strokeStyle = p.sk; c.beginPath(); c.moveTo(x, y - s * 0.8); c.lineTo(x + a * s * 0.45, y - s * 0.05); c.moveTo(x, y - s * 0.8); c.lineTo(x - a * s * 0.45, y - s * 0.05 - Math.abs(a) * s * 0.12); c.stroke();
    c.fillStyle = p.i ? T.b : "#22262e"; c.fillRect(x - s * 0.22, y - s * 0.95, s * 0.44, s * 0.36);
    c.strokeStyle = p.sk; c.lineWidth = s * 0.13; c.beginPath(); if (joy) { c.moveTo(x - s * 0.2, y - s * 1.36); c.lineTo(x - s * 0.42, y - s * 1.95); c.moveTo(x + s * 0.2, y - s * 1.36); c.lineTo(x + s * 0.42, y - s * 1.95); } else { c.moveTo(x - s * 0.2, y - s * 1.36); c.lineTo(x - s * (0.3 - a * 0.25), y - s * 0.95); c.moveTo(x + s * 0.2, y - s * 1.36); c.lineTo(x + s * (0.3 + a * 0.25), y - s * 0.95); } c.stroke();
    c.fillStyle = p.i ? T.a : LUM(T.a) > 150 ? "#2f7d4a" : "#f0c419"; c.fillRect(x - s * 0.25, y - s * 1.46, s * 0.5, s * 0.58); c.fillStyle = "rgba(0,0,0,.16)"; c.fillRect(x - s * 0.25 * dir, y - s * 1.46, s * 0.14 * dir, s * 0.58);
    c.fillStyle = p.sk; c.beginPath(); c.arc(x + dir * s * 0.03, y - s * 1.63, s * 0.16, 0, PI2); c.fill(); c.fillStyle = p.hr; c.beginPath(); c.arc(x, y - s * 1.67, s * 0.16, 3.0, 6.4); c.fill();
  }
  function* pitch(c, e) {
    // the stand over the far line, the boards before it, the grass in bands
    pt(0, -36, 2.4); const top = sy; const st = K.still("stand", 960, 120, crowd); if (st) { const o = ((G.cx * sk * 0.96) % 480 + 480) % 480; c.drawImage(st, -o, top - 118); c.drawImage(st, 960 - o, top - 118); }
    const ads = boards(); for (let i = -8; i < 8; i++) { const x0 = i * 8; pt(x0, -36, 1.1); const xa = sx, ya = sy; pt(x0 + 7.9, -36, 0); if (sx < -4 || xa > W + 4) continue; const q = ads[((i % ads.length) + ads.length) % ads.length], w = sx - xa, h = sy - ya; c.fillStyle = q[1]; c.fillRect(xa, ya, w, h); const f = K.fit(c, q[0], w - 10, 800, h * 0.72, 7); K.words(c, f.s, xa + w / 2, ya + h * 0.54, LUM(q[1]) > 130 ? "#14161a" : "#fff", "center"); }
    yield;
    c.fillStyle = "#2c6b34"; quad(c, -90, -35.9, 90, 60); for (let i = -9; i < 9; i++) { c.fillStyle = i & 1 ? "#37803f" : "#2f7438"; quad(c, i * 6.5, -35.9, i * 6.5 + 6.5, 60); }
    yield;
    c.strokeStyle = "rgba(244,248,240,.86)"; c.lineWidth = 1.7; c.lineCap = "butt"; c.beginPath(); path(c, [[-52, -34], [52, -34], [52, 34], [-52, 34], [-52, -34]]); path(c, [[0, -34], [0, 34]]); { const L = []; for (let i = 0; i <= 28; i++) L.push([Math.cos(i / 28 * PI2) * 9.15, Math.sin(i / 28 * PI2) * 9.15]); path(c, L); }
    for (const s of [-1, 1]) { path(c, [[s * 52, -20.1], [s * 35.5, -20.1], [s * 35.5, 20.1], [s * 52, 20.1]]); path(c, [[s * 52, -9.1], [s * 46.5, -9.1], [s * 46.5, 9.1], [s * 52, 9.1]]); } c.stroke();
    // the goals and their nets
    for (const s of [-1, 1]) { c.strokeStyle = "rgba(236,240,244,.28)"; c.lineWidth = 0.8; c.beginPath(); for (let i = 0; i <= 8; i++) { const z = -3.66 + i * 0.915; path(c, [[s * 52, z, 2.44], [s * 53.4, z, 2.1], [s * 54, z, 0]]); } for (let i = 0; i <= 4; i++) path(c, [[s * 54, -3.66, i * 0.5], [s * 54, 3.66, i * 0.5]]); c.stroke(); c.strokeStyle = "#f6f7f5"; c.lineWidth = 3; c.beginPath(); path(c, [[s * 52, -3.66, 0], [s * 52, -3.66, 2.44], [s * 52, 3.66, 2.44], [s * 52, 3.66, 0]]); c.stroke(); }
    yield;
    const L = G.P.slice().sort(function (a, b) { return a.z - b.z; }); let n = 0, ball = false; const b = G.b, drop = function () { ball = true; pt(b.x, b.z); c.fillStyle = "rgba(6,20,8,.34)"; c.beginPath(); c.ellipse(sx + 2, sy, sk * 0.16, sk * 0.07, 0, 0, PI2); c.fill(); pt(b.x, b.z, b.y + 0.14); c.fillStyle = "#fbfbf8"; c.beginPath(); c.arc(sx, sy, Math.max(2.2, sk * 0.15), 0, PI2); c.fill(); c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 0.7; c.stroke(); };
    for (const p of L) { if (!ball && p.z > b.z) drop(); man(c, p, G.M.t[p.t]); if ((++n & 7) === 0) yield; } if (!ball) drop();
  }
  // the boards round the pitch are let to the shops of the towns
  function boards() { const L = shops(), out = [["Touchline", "#0e1f3f"]]; for (let i = 0; i < L.length && out.length < 7; i++) { const q = L[(i * 7 + day()) % L.length]; if (!out.some(function (z) { return z[0] === q.name; })) out.push([q.name, TINT[q.kind] || "#7a2230"]); } while (out.length < 4) out.push(["News One", "#cf1420"], ["Barometer", "#12b3a6"]); return out; }

  const LIME = "#b9e23a", PINE = "#0c2118";
  function bug(c, M, r, clock) {
    const x = 22, y = 20, h = 28; K.font(c, 800, 18); const w0 = Math.min(150, c.measureText(M.t[0].n).width + 22), w1 = Math.min(150, c.measureText(M.t[1].n).width + 22); let q = x;
    for (const s of [0, 1]) { const w = s ? w1 : w0; c.fillStyle = "rgba(8,20,15,.92)"; c.fillRect(q, y, w, h); c.fillStyle = M.t[s].a; c.fillRect(q, y + h - 4, w, 4); const f = K.fit(c, M.t[s].n, w - 18, 800, 18, 11); K.words(c, f.s, q + w / 2, y + 13, "#fff", "center"); q += w; if (!s) { c.fillStyle = LIME; c.fillRect(q, y, 58, h); K.font(c, 800, 21); K.words(c, r[0] + " : " + r[1], q + 29, y + 15, PINE, "center"); q += 58; } }
    if (clock) { c.fillStyle = "rgba(8,20,15,.92)"; c.fillRect(q + 4, y, 52, h); K.font(c, 700, 18); K.words(c, clock, q + 30, y + 15, "#fff", "center"); }
  }
  function strap(c, tag, big, sub, p) { const y = 280, x = 22; c.save(); c.globalAlpha = p; c.translate((1 - p) * -30, 0); K.font(c, 800, 17); const tw = c.measureText(tag).width + 24; c.fillStyle = LIME; c.fillRect(x, y - 26, tw, 26); K.words(c, tag, x + 12, y - 12, PINE); c.fillStyle = "rgba(8,20,15,.94)"; c.fillRect(x, y, 420, 56); const f = K.fit(c, big, 396, 800, 27, 15); K.words(c, f.s, x + 14, y + 20); const u = K.fit(c, sub, 396, 600, 17, 12); K.words(c, u.s, x + 14, y + 43, "#b9cdbf"); c.restore(); }
  function* rows(c, slot, e, title, M) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#12382a"); g.addColorStop(1, "#081811"); c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = "rgba(255,255,255,.035)"; for (let i = 0; i < 6; i++) c.fillRect(i * 128 - 20, 0, 64, H);
    c.fillStyle = LIME; c.fillRect(0, 0, W, 5); K.font(c, 800, 17); K.words(c, "TOUCHLINE", 28, 28, LIME); K.font(c, 700, 17); K.words(c, K.clock(e.hour), W - 28, 28, "#dfe9e2", "right"); yield;
    if (M) { const r = score(M, title === "Half-time" ? 45 : 99); K.font(c, 700, 18); K.words(c, title, W / 2, 58, "#b9cdbf", "center"); K.font(c, 800, 46); K.words(c, r[0] + " : " + r[1], W / 2, 96, "#fff", "center"); for (const s of [0, 1]) { const f = K.fit(c, M.t[s].n, 200, 800, 30, 17); K.words(c, f.s, s ? 384 : 256, 96, "#fff", s ? "left" : "right"); c.fillStyle = M.t[s].a; c.fillRect(s ? 384 : 156, 116, 100, 4); } const L = M.g.filter(function (q) { return title !== "Half-time" || q.m <= 45; }); K.font(c, 600, 15); for (const s of [0, 1]) L.filter(function (q) { return q.s === s; }).slice(0, 2).forEach(function (q, i) { K.words(c, q.by + " " + q.m + "'", s ? 384 : 256, 136 + i * 18, "#b9cdbf", s ? "left" : "right"); }); yield; }
    const T = table(slot), y0 = 188, n = 6; K.font(c, 600, 14); K.words(c, "How they stand", 60, y0 - 14, "#b9cdbf"); for (const q of [["Played", 400], ["Won", 470], ["Points", 548]]) K.words(c, q[0], q[1], y0 - 14, "#b9cdbf", "center"); yield;
    for (let i = 0; i < T.length && i < n; i++) { const q = T[i], y = y0 + i * 25; c.fillStyle = i & 1 ? "rgba(255,255,255,.05)" : "rgba(255,255,255,.1)"; c.fillRect(28, y, W - 56, 23); c.fillStyle = q.a; c.fillRect(28, y, 6, 23); K.font(c, 800, 17); K.words(c, String(i + 1), 46, y + 12.5, LIME, "center"); K.words(c, q.n, 62, y + 12.5); K.font(c, 700, 17); K.words(c, String(q.p), 400, y + 12.5, "#dfe9e2", "center"); K.words(c, String(q.w), 470, y + 12.5, "#dfe9e2", "center"); K.font(c, 800, 18); K.words(c, String(q.pts), 548, y + 12.5, "#fff", "center"); }
    const N = match(slot + 1), late = Math.floor(e.hour) === 23; K.font(c, 600, 15); const s = M && M.off ? M.off[0] + " and " + M.off[1] + " did not play. They are at war" : title === "Full time" ? late || !N ? "Tomorrow from noon" : "Next, at " + (Math.floor(e.hour) + 1) + ":00: " + N.t[0].n + " and " + N.t[1].n : ""; if (s) K.words(c, K.fit(c, s, W - 60, 600, 16, 12).s, W / 2, 347, "#dfe9e2", "center");
  }
  const slotOf = function (e) { return day() * 24 + Math.floor(e.hour); };
  function* touchline(c, e) {
    const slot = slotOf(e), M = match(slot), w = when(e.hour); if (!M) { yield* rows(c, slot, e, "", null); return; }
    if (w.p === "half" || w.p === "end") { yield* rows(c, slot, e, w.p === "half" ? "Half-time" : "Full time", M); if (w.p === "end") told(M); return; }
    if (!G || G.M !== M || G.second !== w.m >= 45 || e.t - G.at > 2.5 || e.t < G.at) begin(M, w); let dt = Math.min(2.5, Math.max(0, e.t - (G.at == null ? e.t - 0.1 : G.at))); G.at = e.t; if (w.p === "play") while (dt > 0) { play(Math.min(0.06, dt), w.m); dt -= 0.06; } yield;
    yield* pitch(c, e); yield;
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.5, W / 2, H / 2, W * 0.7); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.34)"); c.fillStyle = v; c.fillRect(0, 0, W, H);
    const r = [0, 0]; for (let i = 0; i < G.got; i++) r[M.g[i].s]++; bug(c, M, r, Math.floor(w.m) + "'");
    if (G.goal && G.b.m === "net") strap(c, "GOAL", M.t[G.goal.s].n + " " + r[0] + " : " + r[1], G.goal.by + ", " + Math.max(1, Math.floor(w.m)) + " minutes", K.ease((3.6 - G.b.t) / 0.35)); else if (w.p === "up" || w.m < 5) strap(c, "KICK-OFF", M.t[0].n + " and " + M.t[1].n, M.off ? M.off[0] + " and " + M.off[1] + " do not play. They are at war" : "The match of the hour", K.ease(Math.min(1, w.m + 0.4)));
  }
  // the last one of the day is in the news
  let toldAt = null; function told(M) { if (M.slot % 24 !== 23 || toldAt === M.slot || !News()) return; toldAt = M.slot; const r = score(M, 99), a = M.t[0].n, b = M.t[1].n; News().push(r[0] === r[1] ? a + " and " + b + " part " + r[0] + " : " + r[1] : (r[0] > r[1] ? a : b) + " beat " + (r[0] > r[1] ? b : a) + " " + Math.max(r[0], r[1]) + " : " + Math.min(r[0], r[1]), { cat: "SPORT", look: "sport", key: "match" + M.slot }); }
  TV.channel({ id: "sport", no: 5, name: "Touchline", hue: "#3f7d1e", fps: 12, fpsPhone: 8, back: "noon", on: function (h) { return h >= 12; }, paint: touchline, sound: function () { return "crowd"; } });

  /* ========================================================================
     6. SILVER HOUR: the old silent films
     ======================================================================== */
  const SERIF = 'Georgia,"Times New Roman",serif', FX = 80, FW = 480;
  /* a reel: what is seen, how long, and the cards between. {a}, {b}: two towns of the map */
  const REELS = [
    { t: "The Man from {a}", y: 1911, r: [["title", 6], ["ride", 9], ["card", 5, "He had been away nine years. Nobody in {b} had counted."], ["duel", 13], ["card", 5, "It was about a horse."], ["train", 9], ["card", 4, "He kept the horse."], ["end", 5]] },
    { t: "Last Train to {b}", y: 1909, r: [["title", 6], ["train", 10], ["card", 5, "There was one seat. There were two of them."], ["duel", 13], ["card", 5, "\"You could have asked,\" said the conductor."], ["porch", 9], ["end", 5]] },
    { t: "She Waited in {a}", y: 1914, r: [["title", 6], ["porch", 9], ["card", 5, "Every night she put the lamp out for him."], ["ride", 9], ["card", 5, "He came home. He had married twice on the way."], ["duel", 13], ["card", 4, "She was the better shot."], ["porch", 8], ["end", 5]] },
    { t: "No Water at {b}", y: 1912, r: [["title", 6], ["ride", 10], ["card", 5, "Three days. The well belonged to one man."], ["duel", 13], ["card", 5, "Then it belonged to everybody."], ["train", 9], ["end", 5]] },
  ];
  function reel(e) {
    let t = e.hour * 120, n = day() * 7; for (let k = 0; k < 60; k++) { const R = REELS[(n + k) % REELS.length], len = R.r.reduce(function (a, q) { return a + q[1]; }, 0); if (t < len) { for (const q of R.r) { if (t < q[1]) { const P = Air() ? Air().places() : [], s = n + k, A = P.length ? P[Math.floor(hash(s, 1, 9) * P.length)].name : "Coldwater", B = P.length > 1 ? P[(Math.floor(hash(s, 1, 9) * P.length) + 1 + Math.floor(hash(s, 2, 9) * (P.length - 1))) % P.length].name : "Red Bluff", say = function (z) { return z.replace("{a}", A).replace("{b}", B); }; return { k: q[0], t: t, len: q[1], text: q[2] ? say(q[2]) : null, title: say(R.t), year: R.y, s: s }; } t -= q[1]; } } t -= len; }
    return { k: "end", t: 1, len: 5, title: "", s: 0 };
  }
  const grey = function (v) { v = clamp(Math.round(v), 0, 255); return "rgb(" + v + "," + Math.round(v * 0.965) + "," + Math.round(v * 0.9) + ")"; };
  function backdrop(c, top, low, y) { const g = c.createLinearGradient(0, 0, 0, y); g.addColorStop(0, grey(top)); g.addColorStop(1, grey(low)); c.fillStyle = g; c.fillRect(FX, 0, FW, H); }
  function hills(c, y, h, off, s, col) { c.fillStyle = col; c.beginPath(); c.moveTo(FX, H); for (let i = 0; i <= 24; i++) { const x = FX + i * 20, u = (i * 20 + off) / 100; c.lineTo(x, y - h * (0.5 + 0.32 * Math.sin(u * 1.3 + s) + 0.18 * Math.sin(u * 3.1 + s * 2))); } c.lineTo(FX + FW, H); c.closePath(); c.fill(); }
  const limb = function (c, x0, y0, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  // a horse at the gallop and whoever sits on it, k = its size
  function rider(c, x, y, k, t, col) {
    const g = t * 13, bob = Math.sin(g) * 5 * k, Y = y - 62 * k + bob, tilt = Math.sin(g + 0.6) * 0.07; c.save(); c.translate(x, Y); c.rotate(tilt); c.fillStyle = c.strokeStyle = col; c.lineCap = c.lineJoin = "round";
    c.lineWidth = 7 * k; for (const l of [[-30, 0.0, -1], [-24, 0.9, -1], [27, 2.6, 1], [33, 3.4, 1]]) { const a = Math.sin(g + l[1]), b = Math.cos(g + l[1]), hx = l[0] * k, kx = hx + (a * 20 + l[2] * 3) * k, ky = (27 + Math.max(0, b) * -8) * k; c.lineWidth = 7.5 * k; limb(c, hx, 8 * k, kx, ky, kx + (a * 14 - Math.max(0, b) * 16) * k, ky + (27 - Math.max(0, b) * 14) * k); }
    c.beginPath(); c.ellipse(0, 0, 42 * k, 17 * k, 0, 0, PI2); c.fill(); c.beginPath(); c.ellipse(-28 * k, -1 * k, 19 * k, 18 * k, 0, 0, PI2); c.fill(); c.beginPath(); c.ellipse(28 * k, 0, 18 * k, 17 * k, 0, 0, PI2); c.fill();
    c.beginPath(); c.moveTo(24 * k, -14 * k); c.quadraticCurveTo(44 * k, -34 * k, 55 * k, -46 * k); c.lineTo(62 * k, -52 * k); c.lineTo(63 * k, -45 * k); c.lineTo(84 * k, -31 * k); c.quadraticCurveTo(85 * k, -23 * k, 77 * k, -24 * k); c.lineTo(62 * k, -30 * k); c.quadraticCurveTo(52 * k, -14 * k, 42 * k, 6 * k); c.closePath(); c.fill();
    c.lineWidth = 6 * k; c.beginPath(); c.moveTo(-42 * k, -7 * k); c.quadraticCurveTo(-60 * k, (-14 + Math.sin(g) * 4) * k, -78 * k, (2 + Math.cos(g) * 6) * k); c.stroke(); c.lineWidth = 4 * k; c.beginPath(); c.moveTo(48 * k, -42 * k); c.quadraticCurveTo(34 * k, (-40 + Math.sin(g) * 4) * k, 22 * k, -26 * k); c.stroke();
    // he leans into it, his coat flies
    c.save(); c.translate(-2 * k, -14 * k); c.rotate(0.28 + Math.sin(g + 1) * 0.05); c.beginPath(); c.moveTo(-10 * k, 4 * k); c.lineTo(-12 * k, -34 * k); c.quadraticCurveTo(0, -46 * k, 11 * k, -34 * k); c.lineTo(9 * k, 4 * k); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-9 * k, -28 * k); c.quadraticCurveTo(-34 * k, (-20 + Math.sin(g) * 5) * k, -46 * k, (-4 + Math.cos(g) * 7) * k); c.lineTo(-10 * k, 4 * k); c.closePath(); c.fill(); c.lineWidth = 7 * k; limb(c, 6 * k, -28 * k, 20 * k, -14 * k, 34 * k, -20 * k); c.beginPath(); c.arc(2 * k, -49 * k, 8.5 * k, 0, PI2); c.fill(); c.beginPath(); c.ellipse(2 * k, -54 * k, 19 * k, 3.6 * k, -0.08, 0, PI2); c.fill(); c.fillRect(-8 * k, -68 * k, 20 * k, 14 * k); c.restore(); c.lineWidth = 9 * k; limb(c, -2 * k, -10 * k, 8 * k, 10 * k, 0, 26 * k); c.restore();
  }
  // a man who stands: which way he faces, his gun hand 0 (at the hip) .. 1 (out), how far he has fallen
  function gunman(c, x, y, k, dir, out, fall, col, wide) {
    c.save(); c.translate(x, y); c.scale(dir, 1); c.rotate(-fall * 1.5); c.fillStyle = c.strokeStyle = col; c.lineCap = "round"; c.lineWidth = 9 * k; limb(c, -3 * k, -50 * k, -10 * k, -24 * k, -12 * k, 0); limb(c, 4 * k, -50 * k, 11 * k, -25 * k, 12 * k, 0); c.fillRect(-18 * k, -3 * k, 12 * k, 4 * k); c.fillRect(8 * k, -3 * k, 13 * k, 4 * k);
    c.beginPath(); c.moveTo(-13 * k, -100 * k); c.lineTo(13 * k, -100 * k); c.lineTo((wide ? 20 : 15) * k, -30 * k); c.lineTo((wide ? -22 : -14) * k, -28 * k); c.closePath(); c.fill(); c.lineWidth = 7.5 * k; limb(c, -10 * k, -94 * k, -21 * k, -74 * k, -17 * k, -54 * k);
    const a = lerp(1.35, -0.02, out), ex = 11 + Math.cos(a) * 20, ey = -92 + Math.sin(a) * 20, hx = ex + Math.cos(lerp(1.0, 0, out)) * 19, hy = ey + Math.sin(lerp(1.0, 0, out)) * 19; limb(c, 11 * k, -94 * k, ex * k, ey * k, hx * k, hy * k); if (out > 0.4) { c.lineWidth = 4 * k; c.beginPath(); c.moveTo(hx * k, (hy - 2) * k); c.lineTo((hx + 17) * k, (hy - 3) * k); c.stroke(); }
    c.beginPath(); c.arc(0, -112 * k, 10 * k, 0, PI2); c.fill(); if (fall < 0.4) { c.beginPath(); c.ellipse(0, -118 * k, 23 * k, 4 * k, -0.05, 0, PI2); c.fill(); c.beginPath(); c.moveTo(-11 * k, -118 * k); c.lineTo(-9 * k, -134 * k); c.quadraticCurveTo(0, -129 * k, 9 * k, -134 * k); c.lineTo(11 * k, -118 * k); c.closePath(); c.fill(); } c.restore();
  }
  function front(c, x, y, w, h, col, lit, word) { c.fillStyle = col; c.fillRect(x, y - h, w, h); c.fillRect(x - 4, y - h - 6, w + 8, 9); c.fillStyle = lit; const n = Math.max(1, Math.round(w / 34)); for (let i = 0; i < n; i++) c.fillRect(x + (i + 0.5) * w / n - 6, y - h * 0.86, 12, h * 0.2); c.fillRect(x + w * 0.4, y - h * 0.36, w * 0.2, h * 0.36); if (word) { c.fillStyle = lit; c.fillRect(x + w * 0.12, y - h * 0.58, w * 0.76, h * 0.13); c.font = "bold " + Math.round(h * 0.1) + "px " + SERIF; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = col; c.fillText(word, x + w / 2, y - h * 0.51); } }
  const SEEN = {
    ride: function* (c, R) {
      backdrop(c, 96, 226, 250); c.fillStyle = grey(246); c.beginPath(); c.arc(FX + 330, 168, 44, 0, PI2); c.fill(); hills(c, 214, 70, R.t * 7, 1.2, grey(150)); hills(c, 246, 64, R.t * 16, 4.1, grey(104)); yield;
      hills(c, 300, 26, R.t * 60, 2.2, grey(48)); const x = FX - 60 + (R.t / R.len) * (FW + 40) * 0.75 + 40; rider(c, x, 288, 0.92, R.t, grey(16)); yield; for (let i = 0; i < 9; i++) { const u = (R.t * 1.7 + i / 9) % 1; c.fillStyle = "rgba(214,206,190," + (0.34 * (1 - u)).toFixed(2) + ")"; c.beginPath(); c.arc(x - 44 - u * 74, 286 - u * 22 + (i % 3) * 4, 5 + u * 17, 0, PI2); c.fill(); }
      hills(c, 338, 22, R.t * 130, 0.4, grey(14)); for (let i = 0; i < 5; i++) { const q = FX + (((i * 173 - R.t * 130) % 640) + 640) % 640 - 60, h = 34 + (i * 13) % 26; c.strokeStyle = grey(12); c.lineCap = "round"; c.lineWidth = 9; c.beginPath(); c.moveTo(q, 344); c.lineTo(q, 344 - h * 1.5); c.stroke(); c.lineWidth = 6; limb(c, q, 344 - h * 0.7, q + 15, 344 - h * 0.7, q + 15, 344 - h * 1.15); limb(c, q, 344 - h * 0.95, q - 13, 344 - h * 0.95, q - 13, 344 - h * 1.3); }
    },
    duel: function* (c, R) {
      const T = R.t, shot = 8.4, near = T > 4.6 && T < 7.6; backdrop(c, 150, 236, 270);
      if (near) { // the hand over the holster
        c.fillStyle = grey(216); c.fillRect(FX, 0, FW, H); front(c, FX + 260, 330, 190, 220, grey(178), grey(204)); yield; c.fillStyle = grey(38); c.beginPath(); c.moveTo(FX + 60, 0); c.lineTo(FX + 250, 0); c.lineTo(FX + 236, H); c.lineTo(FX + 40, H); c.closePath(); c.fill(); c.fillStyle = grey(16); c.fillRect(FX + 44, 128, 206, 26); c.fillStyle = grey(120); c.fillRect(FX + 128, 126, 30, 30); c.fillStyle = grey(10); c.beginPath(); c.moveTo(FX + 206, 146); c.lineTo(FX + 252, 150); c.lineTo(FX + 240, 262); c.lineTo(FX + 214, 262); c.closePath(); c.fill(); c.lineWidth = 17; c.lineCap = "round"; c.strokeStyle = grey(8); c.beginPath(); c.moveTo(FX + 226, 152); c.quadraticCurveTo(FX + 232, 116, FX + 262, 118); c.stroke();
        const w = Math.sin(T * 9) * 3; c.strokeStyle = grey(116); c.lineWidth = 13; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(FX + 322 - i * 4, 84 + i * 13); c.quadraticCurveTo(FX + 290 + w, 88 + i * 15, FX + 272 + (i % 2) * 5 + w * (1 + i * 0.4), 108 + i * 17); c.stroke(); } c.fillStyle = grey(124); c.beginPath(); c.ellipse(FX + 340, 96, 34, 30, 0.4, 0, PI2); c.fill(); c.strokeStyle = grey(70); c.lineWidth = 2; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(FX + 318 - i * 4, 78 + i * 13); c.lineTo(FX + 292 + w - i * 2, 84 + i * 15); c.stroke(); } c.fillStyle = grey(38); c.beginPath(); c.moveTo(FX + 352, 60); c.lineTo(FX + 480, 0); c.lineTo(FX + 480, 110); c.lineTo(FX + 366, 126); c.closePath(); c.fill(); return;
      }
      front(c, FX + 10, 262, 96, 128, grey(128), grey(74), "SALOON"); front(c, FX + 118, 262, 70, 92, grey(150), grey(94)); front(c, FX + 300, 262, 84, 104, grey(142), grey(88), "BANK"); front(c, FX + 394, 262, 92, 140, grey(122), grey(70), "HOTEL"); yield;
      const g = c.createLinearGradient(0, 258, 0, H); g.addColorStop(0, grey(206)); g.addColorStop(1, grey(150)); c.fillStyle = g; c.fillRect(FX, 260, FW, 100); const o = T > shot ? 1 : clamp((T - shot + 0.35) / 0.3, 0, 1), f = clamp((T - shot - 0.45) / 0.7, 0, 1); c.fillStyle = "rgba(40,36,30,.3)"; for (const x of [FX + 96, FX + 384]) { c.beginPath(); c.ellipse(x + 26, 336, 46, 6, 0, 0, PI2); c.fill(); }
      gunman(c, FX + 96, 336, 1.12, 1, T > shot + 2 ? clamp(1 - (T - shot - 2) / 0.6, 0, 1) : o, 0, grey(18), true); gunman(c, FX + 384, 336, 1.08, -1, clamp((T - shot + 0.12) / 0.4, 0, 1) * (1 - f), f * f, grey(30)); yield;
      { const u = (T * 0.16) % 1, x = FX - 20 + u * (FW + 40), y = 330 - Math.abs(Math.sin(T * 5)) * 13; c.strokeStyle = grey(92); c.lineWidth = 1.4; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(x, y, 5 + i * 1.7, T * 4 + i, T * 4 + i + 4); c.stroke(); } }
      if (T > shot && T < shot + 0.16) { c.fillStyle = "rgba(255,252,240,.9)"; c.beginPath(); c.arc(FX + 170, 230, 24, 0, PI2); c.fill(); } if (T > shot && T < shot + 2.6) { const u = (T - shot) / 2.6; for (let i = 0; i < 6; i++) { c.fillStyle = "rgba(240,236,226," + (0.5 * (1 - u)).toFixed(2) + ")"; c.beginPath(); c.arc(FX + 170 + i * 8 * u + i * 3, 230 - u * 34 - i * 3, 7 + u * 20, 0, PI2); c.fill(); } }
    },
    train: function* (c, R) {
      backdrop(c, 20, 86, 300); c.fillStyle = grey(230); c.beginPath(); c.arc(FX + 380, 74, 26, 0, PI2); c.fill(); c.fillStyle = grey(200); for (let i = 0; i < 30; i++) c.fillRect(FX + hash(i, 1, 4) * FW, hash(i, 2, 4) * 170, 1.4, 1.4); hills(c, 236, 80, 40, 3.3, grey(46)); yield;
      const y = 236, x = FX - 180 + R.t * 74, t = R.t; c.strokeStyle = grey(10); c.lineWidth = 4; c.fillStyle = grey(10); c.fillRect(FX, y, FW, 9); for (let i = 0; i < 13; i++) { const q = FX + i * 40 + 6; c.lineWidth = 4; limb(c, q, y + 6, q, H - 40, q, H); c.lineWidth = 2; limb(c, q, y + 14, q + 40, H - 36, q + 40, H); limb(c, q + 40, y + 14, q, H - 36, q, H); } yield;
      for (let i = 0; i < 12; i++) { const u = (t * 0.5 + i / 12) % 1; c.fillStyle = "rgba(178,172,160," + (0.5 * (1 - u)).toFixed(2) + ")"; c.beginPath(); c.arc(x + 116 - u * 210, y - 78 - u * 62 + Math.sin(i * 2 + t) * 4, 8 + u * 27, 0, PI2); c.fill(); } yield;
      const K1 = grey(6); c.fillStyle = K1; c.fillRect(x, y - 44, 92, 26); c.fillRect(x - 8, y - 66, 34, 48); c.fillRect(x - 13, y - 70, 44, 6); c.beginPath(); c.arc(x + 92, y - 31, 13, -1.57, 1.57); c.fill(); c.fillRect(x + 66, y - 68, 11, 26); c.beginPath(); c.moveTo(x + 61, y - 78); c.lineTo(x + 82, y - 78); c.lineTo(x + 77, y - 66); c.lineTo(x + 66, y - 66); c.closePath(); c.fill(); c.fillRect(x + 40, y - 52, 13, 9); c.beginPath(); c.moveTo(x + 98, y - 14); c.lineTo(x + 122, y + 1); c.lineTo(x + 92, y + 1); c.closePath(); c.fill(); for (let i = 0; i < 4; i++) { const w = x - 104 - i * 98; c.fillRect(w, y - 56, 90, 40); c.fillRect(w - 4, y - 61, 98, 6); c.fillStyle = "rgba(236,226,200,.86)"; for (let j = 0; j < 5; j++) c.fillRect(w + 8 + j * 16.5, y - 48, 9, 14); c.fillStyle = K1; }
      c.strokeStyle = K1; c.lineWidth = 3; for (const q of [[x + 14, 11], [x + 42, 11], [x + 68, 8], [x + 86, 8]]) { c.beginPath(); c.arc(q[0], y - q[1], q[1], 0, PI2); c.stroke(); for (let i = 0; i < 3; i++) { const a = t * 9 + i * 1.047; c.beginPath(); c.moveTo(q[0] - Math.cos(a) * q[1], y - q[1] - Math.sin(a) * q[1]); c.lineTo(q[0] + Math.cos(a) * q[1], y - q[1] + Math.sin(a) * q[1]); c.stroke(); } } for (let i = 0; i < 4; i++) for (const o of [16, 74]) { c.beginPath(); c.arc(x - 104 - i * 98 + o, y - 7, 7, 0, PI2); c.fill(); } const L = c.createLinearGradient(x + 104, 0, x + 260, 0); L.addColorStop(0, "rgba(250,244,220,.6)"); L.addColorStop(1, "rgba(250,244,220,0)"); c.fillStyle = L; c.beginPath(); c.moveTo(x + 104, y - 36); c.lineTo(x + 260, y - 66); c.lineTo(x + 260, y - 4); c.closePath(); c.fill();
    },
    porch: function* (c, R) {
      backdrop(c, 16, 60, 300); hills(c, 238, 44, 10, 5.5, grey(34)); c.fillStyle = grey(210); for (let i = 0; i < 26; i++) c.fillRect(FX + hash(i, 5, 4) * FW, hash(i, 6, 4) * 150, 1.4, 1.4); yield; c.fillStyle = grey(22); c.fillRect(FX, 300, FW, 60); const t = R.t, f = 0.86 + 0.14 * Math.sin(t * 7) * Math.sin(t * 3.1);
      c.fillStyle = grey(44); c.fillRect(FX + 214, 120, 266, 182); c.fillStyle = grey(30); c.beginPath(); c.moveTo(FX + 196, 122); c.lineTo(FX + 262, 62); c.lineTo(FX + 480, 62); c.lineTo(FX + 480, 122); c.closePath(); c.fill(); c.fillStyle = "rgba(240,226,186," + (0.86 * f).toFixed(2) + ")"; c.fillRect(FX + 372, 158, 52, 60); c.fillStyle = grey(44); c.fillRect(FX + 396, 158, 4, 60); c.fillRect(FX + 372, 186, 52, 4); c.fillStyle = grey(20); c.fillRect(FX + 292, 176, 46, 126); c.fillStyle = grey(58); c.fillRect(FX + 150, 296, 330, 8); for (const x of [156, 238]) c.fillRect(FX + x, 128, 7, 170); c.fillRect(FX + 146, 122, 100, 8); yield;
      const lx = FX + 176, ly = 182 + Math.sin(t * 1.4) * 1.5, g = c.createRadialGradient(lx, ly, 2, lx, ly, 120 * f); g.addColorStop(0, "rgba(255,246,214,.95)"); g.addColorStop(0.12, "rgba(248,232,188,.5)"); g.addColorStop(1, "rgba(240,220,170,0)"); c.fillStyle = g; c.fillRect(FX, 50, FW, 250);
      // she: a long dress, her hair up, the lamp held out
      const x = FX + 122, y = 336, b = Math.sin(t * 1.3) * 2; c.fillStyle = c.strokeStyle = grey(10); c.beginPath(); c.moveTo(x - 10, y - 104); c.quadraticCurveTo(x - 9, y - 80, x - 8, y - 74); c.quadraticCurveTo(x - 26, y - 34, x - 34 + b, y); c.lineTo(x + 36 + b, y); c.quadraticCurveTo(x + 22, y - 40, x + 9, y - 74); c.quadraticCurveTo(x + 11, y - 88, x + 12, y - 104); c.closePath(); c.fill(); c.beginPath(); c.arc(x + 2, y - 120, 10, 0, PI2); c.fill(); c.beginPath(); c.arc(x - 6, y - 128, 7, 0, PI2); c.fill(); c.fillRect(x - 3, y - 112, 8, 10); c.lineWidth = 6.5; c.lineCap = "round"; limb(c, x + 8, y - 98, x + 28, y - 112, lx - 4, ly - 14); c.lineWidth = 2; c.strokeRect(lx - 6, ly - 10, 12, 18); yield;
      if (R.len > 8.5) { const k = clamp(R.t / R.len, 0, 1); rider(c, FX + 40 + k * 26, 268, 0.2 + k * 0.14, R.t * 0.55, grey(14)); }
    },
  };
  function frame(c, big, small) { c.fillStyle = grey(14); c.fillRect(FX, 0, FW, H); c.strokeStyle = grey(196); c.lineWidth = 2; c.strokeRect(FX + 26, 24, FW - 52, H - 48); c.lineWidth = 1; c.strokeRect(FX + 33, 31, FW - 66, H - 62); for (const q of [[FX + 26, 24], [FX + FW - 26, 24], [FX + 26, H - 24], [FX + FW - 26, H - 24]]) { c.fillStyle = grey(14); c.beginPath(); c.arc(q[0], q[1], 13, 0, PI2); c.fill(); c.beginPath(); c.arc(q[0], q[1], 9, 0, PI2); c.stroke(); c.beginPath(); c.arc(q[0], q[1], 3.4, 0, PI2); c.fillStyle = grey(196); c.fill(); }
    c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = grey(232); let px = small == null ? 30 : 44; c.font = "italic " + px + "px " + SERIF; let L = K.wrap(c, big, FW - 120, 5); while ((L.length > 3 || L.some(function (l) { return c.measureText(l).width > FW - 110; })) && px > 20) { px -= 2; c.font = "italic " + px + "px " + SERIF; L = K.wrap(c, big, FW - 120, 5); } const y = H / 2 - (L.length - 1) * px * 0.65 - (small ? 14 : 0); L.forEach(function (l, i) { c.fillText(l, FX + FW / 2, y + i * px * 1.3); }); if (small) { c.font = "17px " + SERIF; c.fillText(small, FX + FW / 2, y + L.length * px * 1.3 + 10); } }
  function grain(q, w, h) { const im = q.createImageData ? q.createImageData(w, h) : null; if (!im) return false; let s = 1234567; for (let i = 0; i < im.data.length; i += 4) { s = Math.imul(s, 1664525) + 1013904223 | 0; const v = (s >>> 24); im.data[i] = im.data[i + 1] = im.data[i + 2] = v > 127 ? 255 : 0; im.data[i + 3] = Math.abs(v - 127) >> 2; } q.putImageData(im, 0, 0); return true; }
  function* silver(c, e) {
    const R = reel(e), n = Math.floor(e.t * 11), jy = (hash(n, 1, 3) - 0.5) * (hash(n, 2, 3) < 0.04 ? 22 : 1.6), jx = (hash(n, 3, 3) - 0.5) * 1.4; c.fillStyle = "#050505"; c.fillRect(0, 0, W, H); c.save(); c.beginPath(); c.rect(FX, 0, FW, H); c.clip(); c.translate(jx, jy);
    if (R.k === "title") frame(c, R.title, "A picture in five parts. " + R.year); else if (R.k === "end") frame(c, "The End", ""); else if (R.k === "card") frame(c, R.text, null); else yield* SEEN[R.k](c, R);
    c.restore(); yield; c.save(); c.beginPath(); c.rect(FX, 0, FW, H); c.clip();
    // what eighty years in a tin have done to it
    const f = hash(n, 4, 3); c.fillStyle = f > 0.5 ? "rgba(255,250,236," + ((f - 0.5) * 0.12).toFixed(3) + ")" : "rgba(0,0,0," + ((0.5 - f) * 0.24).toFixed(3) + ")"; c.fillRect(FX, 0, FW, H); const g = K.still("grain", 160, 160, grain); if (g) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) c.drawImage(g, FX - hash(n, 5, 3) * 150 + i * 160, -hash(n, 6, 3) * 150 + j * 160); yield;
    c.lineWidth = 1; for (let i = 0; i < 3; i++) if (hash(Math.floor(n / 9), i, 8) < 0.5) { const x = FX + hash(Math.floor(n / 9), i, 9) * FW + (hash(n, i, 9) - 0.5) * 3; c.strokeStyle = i ? "rgba(255,255,255,.22)" : "rgba(0,0,0,.4)"; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 1, H); c.stroke(); } for (let i = 0; i < 4; i++) if (hash(n, i, 10) < 0.3) { c.fillStyle = hash(n, i, 11) < 0.5 ? "rgba(255,255,255,.6)" : "rgba(0,0,0,.7)"; c.beginPath(); c.ellipse(FX + hash(n, i, 12) * FW, hash(n, i, 13) * H, 1 + hash(n, i, 14) * 4, 1 + hash(n, i, 15) * 2, hash(n, i, 16) * 3, 0, PI2); c.fill(); }
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, FW * 0.62); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.62)"); c.fillStyle = v; c.fillRect(FX, 0, FW, H); const k = Math.min(R.t, R.len - R.t) / 0.5; if (k < 1) { c.fillStyle = "rgba(0,0,0," + (1 - Math.max(0, k)).toFixed(2) + ")"; c.fillRect(FX, 0, FW, H); } c.restore();
    c.fillStyle = "rgba(255,255,255,.5)"; K.font(c, 700, 13); K.words(c, "SILVER HOUR", W - 10, 18, "rgba(230,226,214,.62)", "right");
  }
  TV.channel({ id: "film", no: 6, name: "Silver Hour", hue: "#4a463e", fps: 12, fpsPhone: 8, paint: silver, sound: function () { return "piano"; } });

  /* ========================================================================
     7. SHOPFRONT: the shops, as they stand
     ======================================================================== */
  const TINT = { guns: "#8a2a1e", food: "#d9541e", electronics: "#1f5fd0", clothing: "#7a3fa0", jewelry: "#0f5a63", pawn: "#8a6414", pharmacy: "#138a5c", drugs: "#138a5c", hardware: "#c98a12", bar: "#6e1f3a", gym: "#20242c", barber: "#b3282f", gas: "#c23a1c", eyewear: "#2f6f86", carlot: "#20407c", chop: "#3a3f46", security: "#24324a" };
  const LINES = {
    guns: ["Bring a friend. Leave with a bigger one.", "You will not need it. Until you do.", "We do not ask. We do sell."], food: ["Hot until it is not.", "Nobody has died here this week.", "Eat now. Think later."],
    electronics: ["Your old one knew too much.", "It is louder than your neighbour.", "Plug it in and see."], clothing: ["You are going out in that?", "Nobody will know you. That can help.", "It hides a lot."], jewelry: ["Say sorry properly.", "She will count the stones.", "It was not cheap. That is the point."],
    pawn: ["Somebody else's bad week.", "It was his. Now it is yours.", "We buy it back. For less."], pharmacy: ["Stop the bleeding.", "Open when it hurts.", "Take two."], hardware: ["For things that must stay shut.", "Dig your own.", "It holds. We have tried."], bar: ["They know your name. They are not saying.", "One more never hurt. The sixth did."],
    gym: ["He trains here too.", "Hit something that is paid for it."], barber: ["A new head by noon.", "The police are looking for the old one."], gas: ["You will not get far on that.", "Fill it before you need it."], eyewear: ["Did you see his face? Now you will.", "Dark ones, for the morning after."], carlot: ["It goes faster than theirs.", "One careful owner. He is not coming back."],
  };
  let SH = null, shAt = -1e9;
  function shops() {
    if (SH && CBZ.now - shAt < 45000 && CBZ.now >= shAt) return SH; shAt = CBZ.now || 0; const A = CBZ.city && CBZ.city.arena || {}, E = CBZ.cityEcon, L = [], seen = {}, all = (A.shopLots || []).slice(), T = CBZ.frontier && CBZ.frontier.towns; if (T) for (const t of T) for (const l of t && t.shops || []) if (all.indexOf(l) < 0) all.push(l);
    for (const l of all) { const b = l && l.building, k = b && (b.shop && b.shop.kind || l.kind || b.kind), n = b && b.name; if (!n || !k || seen[n] || l.demolished || !(LINES[k] || TINT[k])) continue; seen[n] = 1; const S = (safe(function () { return E.stockFor(k); }, null) || []).filter(function (w) { return E.ITEMS[w] && E.buyPrice(w) > 0; }); L.push({ name: String(n), kind: k, x: l.cx, z: l.cz, town: Air() ? Air().name(l.cx, l.cz) || "" : "", stock: S }); }
    return (SH = L);
  }
  // the picture of a thing: the photograph the bag shows of it (city/itemicons.js)
  const PICS = new Map();
  function pic(name) {
    const src = CBZ.itemIcon ? safe(function () { return CBZ.itemIcon(name); }, "") : ""; if (!src) return null; const e = PICS.get(name); if (e && e.src0 === src) return e.im.complete && e.im.naturalWidth ? e.im : null; if (typeof Image !== "function") return null;
    const im = new Image(); im.src = src; PICS.set(name, { im: im, src0: src }); if (PICS.size > 24) PICS.delete(PICS.keys().next().value); return e && e.im.complete && e.im.naturalWidth ? e.im : null;
  }
  const SPOT = 11; const AD = { q: null, i: -1 };
  // the shop that is on: another every eleven seconds, a different first one every day
  function spotOf(e) { const L = shops(); if (!L.length) return null; const n = Math.floor(e.t / SPOT) + day() * 31, s = Math.floor(hash(day(), 3, 21) * L.length), step = L.length % 7 ? 7 : 5; const q = L[(s + n * step) % L.length], i = n; if (AD.i !== i) { AD.i = i; AD.q = q; const S = q.stock, a = Math.floor(hash(i, 1, 22) * Math.max(1, S.length)); AD.w = S.length ? [S[a], S[(a + 1) % S.length], S[(a + 2) % S.length]].filter(function (w, k, A) { return A.indexOf(w) === k; }) : []; const l = LINES[q.kind] || ["Come in."]; AD.line = l[Math.floor(hash(i, 2, 23) * l.length)]; } return { q: AD.q, t: e.t % SPOT, w: AD.w, line: AD.line }; }
  const cash = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  function star(c, x, y, r, col, t) { c.save(); c.translate(x, y); c.rotate(-0.12 + Math.sin(t * 2) * 0.03); c.fillStyle = col; c.beginPath(); for (let i = 0; i < 28; i++) { const a = i / 28 * PI2, q = i & 1 ? r * 0.86 : r; if (i) c.lineTo(Math.cos(a) * q, Math.sin(a) * q); else c.moveTo(q, 0); } c.closePath(); c.fill(); c.restore(); }
  function* shopfront(c, e) {
    const S = spotOf(e); if (!S) { c.fillStyle = "#20407c"; c.fillRect(0, 0, W, H); K.font(c, 800, 44); K.words(c, "This space is for sale", W / 2, H / 2, "#fff", "center"); return; }
    const q = S.q, hue = TINT[q.kind] || "#7a2230", t = S.t; for (const w of S.w) pic(w); yield;
    if (t < 3.6 && Air()) { // the house itself, from across the street
      const Q = yield* Air().read(q.x, q.z, 46), R = Air().road(Q, q.x, q.z); let az = 0.6; if (R) az = Math.atan2(R.x - q.x, R.z - q.z) + 0.35; yield* Air().strokes(c, 0, 0, W, H, { x: q.x, z: q.z, r: 25 - t * 1.4, az: az + t * 0.03, h: 11, dist: 40, t: e.t }); yield;
      const g = c.createLinearGradient(0, H * 0.45, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.8)"); c.fillStyle = g; c.fillRect(0, H * 0.45, W, H * 0.55); const p = K.ease(t / 0.5), n = K.fit(c, q.name, W - 80, 800, 56, 26); c.save(); c.globalAlpha = p; c.fillStyle = hue; c.fillRect(30, 246, 8, 72); K.font(c, 800, n.px); K.words(c, n.s, 52 + (1 - p) * -24, 274); K.font(c, 600, 22); K.words(c, q.town ? "In " + q.town : "Down the road", 52, 310, "#e9e4d8"); c.restore();
    } else {
      const g = c.createRadialGradient(W * 0.36, H * 0.42, 20, W * 0.36, H * 0.42, W * 0.8); g.addColorStop(0, mixW(hue, 0.42)); g.addColorStop(0.5, hue); g.addColorStop(1, mixB(hue, 0.6)); c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = "rgba(255,255,255,.05)"; for (let i = 0; i < 12; i++) { const a = i / 12 * PI2 + e.t * 0.12; c.beginPath(); c.moveTo(W * 0.36, H * 0.42); c.arc(W * 0.36, H * 0.42, 620, a, a + 0.26); c.closePath(); c.fill(); } yield;
      const k = t - 3.6, n = Math.max(1, S.w.length), i = Math.min(n - 1, Math.floor(k / (6 / n))), u = k - i * (6 / n), w = S.w[i], im = w ? pic(w) : null, p = K.ease(u / 0.4);
      if (w && im && k < 6) { const s = 210 * (0.82 + 0.18 * p), y = 156 + Math.sin(e.t * 1.8) * 4; c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.ellipse(230, 262, 92, 12, 0, 0, PI2); c.fill(); c.save(); c.globalAlpha = p; c.translate(230, y); c.rotate(Math.sin(e.t * 1.1) * 0.05); if (c.imageSmoothingQuality) c.imageSmoothingQuality = "high"; c.drawImage(im, -s / 2, -s / 2, s, s); c.restore(); yield; star(c, 476, 126, 82 * p, "#ffd21c", e.t); const m = cash(CBZ.cityEcon.buyPrice(w)), f = K.fit(c, m, 128, 800, 48, 20); K.font(c, 800, f.px); K.words(c, f.s, 476, 128, "#1a1408", "center"); const z = K.fit(c, String(w), 330, 800, 34, 18); K.words(c, z.s, 230, 292, "#fff", "center"); }
      else { const L = (K.font(c, 800, 40), K.wrap(c, S.line, W - 120, 3)); L.forEach(function (l, j) { K.words(c, l, W / 2, 150 + (j - (L.length - 1) / 2) * 48, "#fff", "center"); }); }
      yield; c.fillStyle = "rgba(10,10,12,.86)"; c.fillRect(0, H - 48, W, 48); c.fillStyle = "#ffd21c"; c.fillRect(0, H - 48, W, 3); const a = K.fit(c, q.name, 330, 800, 24, 14); K.words(c, a.s, 28, H - 23); if (q.town) { K.font(c, 700, 20); K.words(c, q.town, W - 28, H - 23, "#ffd21c", "right"); }
    }
    K.font(c, 800, 15); c.fillStyle = "rgba(10,10,12,.7)"; c.fillRect(W - 128, 18, 106, 23); K.words(c, "SHOPFRONT", W - 75, 30, "#ffd21c", "center");
  }
  function mixW(h, k) { const p = [1, 3, 5].map(function (i) { const v = parseInt(h.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k); }); return "rgb(" + p.join(",") + ")"; }
  function mixB(h, k) { const p = [1, 3, 5].map(function (i) { return Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - k)); }); return "rgb(" + p.join(",") + ")"; }
  TV.channel({ id: "shops", no: 7, name: "Shopfront", hue: "#8a6414", fps: 10, fpsPhone: 6, paint: shopfront, warm: function* (e) { const S = spotOf(e); yield; if (S) for (const w of S.w) { pic(w); yield; } }, sound: function () { return "jingle"; },
    word: function () { const q = AD.q, M = CBZ.fullMap; return q && M && M.setWaypoint ? { id: "tv-shop", label: "Find shop", fn: function () { try { M.setWaypoint(q.x, q.z, q.name); } catch (e) {} } } : null; } });

  TV._more = { match: match, score: score, table: table, clubs: clubs, when: when, reel: reel, shops: shops, spotOf: spotOf, game: function () { return G; }, play: play };
})();
