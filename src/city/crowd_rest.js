/* ============================================================
   city/crowd_rest.js   CBZ.crowdRest: THE REST OF THEM.

   The news says twenty-eight thousand people are at the Mansion and a phone
   walks fifteen hundred of them (city/mob.js: each of those has a place, a
   sign, a temper, a body that can be struck). From a window two hundred metres
   off they were a dark line behind a hedge. This file stands the rest of them
   behind those: the same bodies in the same clothes (entities/crowdgpu.js, two
   triangles each past the near band, one draw call), a few thousand on a phone,
   filling the road as wide as so many people are.

   Nobody here is a prop that appears. Every one has a place on ground that can
   be walked to from the street in front of the gate, and a way from it to the
   edge of the neighbourhood (one flood over a two-metre grid of what stands
   there). He comes in along it when the crowd grows and goes out along it when
   it breaks up: one number a person, how far from his place he still is.

   A nearby person may join the simulated front ranks without changing
   clothes or position. The others turn, step aside and close the gap again.
   Impacts can still wake anyone in their radius into the crowd store.

     CBZ.crowdRest.tick(mobs, dt, H)   city/mob.js calls it once a frame; H is
                                       what of mob.js it needs (hooks below)
     CBZ.crowdRest.count(id)           how many of them stand or walk there now
     CBZ.crowdRest.audit()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.crowdRest) return;

  const PHONE = CBZ.deviceClass === "phone";
  const budget = PHONE ? 10000 : CBZ.deviceClass === "tablet" ? 14000 : 32000;
  const MAX = Math.min(48000, Math.max(1, Math.floor(+(CBZ.CONFIG || {}).CROWD_REST_MAX || budget)));
  const CELL = 2;                  // m: the grid of what stands there
  const NODE = 6, NODES = 15;      // a way out: a point every six metres, ninety metres of it
  const SEEN = 420;                // m: nobody of theirs is drawn further off
  const ROOM = 0.83;               // m: personal space on foot
  const WALK = 1.45, RUN = 4.2;
  const SLICE = PHONE ? 96 : 160;                // places looked for a frame
  const L_ = [];                   // one entry a crowd
  let H = null;

  function plan(m) {
    // `full` people on the ground they need, thinner toward the back: from the front it is a wall of heads either way
    // (who walks may become fewer when a second crowd comes: the places right behind them are looked for too, and stand empty until then)
    const K0 = Math.max(30, Math.floor(m.cap * 0.45)), K1 = Math.max(K0 + 1, m.full), N = Math.min(MAX, Math.ceil(K1 - K0)), R = H.PER * Math.sqrt(K1) * 1.12, sa = Math.sqrt(m.aspect);
    const hw = R * sa + NODE * NODES, back = R / sa + NODE * NODES, fx = Math.sin(m.face), fz = Math.cos(m.face);
    // the box round them, along the world's axes
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const c of [[-hw, 10], [hw, 10], [-hw, -back], [hw, -back]]) { const x = m.at.x + c[0] * fz + c[1] * fx, z = m.at.z - c[0] * fx + c[1] * fz; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const nx = Math.ceil((x1 - x0) / CELL), nz = Math.ceil((z1 - z0) / CELL), occ = new Uint8Array(nx * nz), G = { x0: x0, z0: z0, nx: nx, nz: nz, occ: occ, out: null };
    let reach = null; const todo = [];                              // (one of these a frame: together they are a frame of a phone, once)
    todo.push(function () {
    const C = CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2, []) : CBZ.colliders || [];
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c.minX == null || c.pushProp || c.maxX < x0 || c.minX > x1 || c.maxZ < z0 || c.minZ > z1 || (c.y1 != null && c.y1 < 0.9) || (c.y0 != null && c.y0 > 1.7)) continue;
      const a0 = Math.max(0, Math.floor((c.minX - 0.3 - x0) / CELL)), a1 = Math.min(nx - 1, Math.floor((c.maxX + 0.3 - x0) / CELL)), b0 = Math.max(0, Math.floor((c.minZ - 0.3 - z0) / CELL)), b1 = Math.min(nz - 1, Math.floor((c.maxZ + 0.3 - z0) / CELL));
      // (a post or a tree takes a corner of its cell, and there is room round it)
      if (c.maxX - c.minX < 0.9 && c.maxZ - c.minZ < 0.9) continue;
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) occ[b * nx + a] = 1;
    }
    });
    todo.push(function () {
    // secured ground is not theirs (the Mansion's own lawn, whatever stands open)
    // (asked every eight metres, and cell by cell only where the answer changes: it is a rectangle, and there are twenty thousand cells)
    const shut = function (a, b) { return H.keepOut(m, x0 + (a + 0.5) * CELL, z0 + (b + 0.5) * CELL).moved ? 1 : 0; };
    for (let b = 0; b < nz; b++) for (let a = 0, was = shut(0, b); a < nx; a += 4) {
      const e = Math.min(nx - 1, a + 4), at = shut(e, b);
      if (was || at) for (let c = a; c < Math.min(nx, a + 4); c++) if (was && at || shut(c, b)) occ[b * nx + c] = 1;
      was = at;
    }
    });
    // the ground that can be walked to from where they stand...
    todo.push(function () { reach = flood(G, [cellOf(G, m.at.x - fx * 3, m.at.z - fz * 3)]); });
    // ...and how far it is from there to the edge of all this
    todo.push(function () {
    const rim = [];
    for (let a = 0; a < nx; a++) for (const b of [0, nz - 1]) if (reach[b * nx + a] >= 0) rim.push(b * nx + a);
    for (let b = 0; b < nz; b++) for (const a of [0, nx - 1]) if (reach[b * nx + a] >= 0) rim.push(b * nx + a);
    G.out = rim.length ? flood(G, rim) : null;
    });
    return { todo: todo, m: m, G: G, K0: K0, K1: K1, N: N, k: 0, n: 0, sa: sa, fx: fx, fz: fz, id: m.id, ax: m.at.x, az: m.at.z,
      x: new Float32Array(N), z: new Float32Array(N), y: new Float32Array(N), s: new Float32Array(N), len: new Float32Array(N), ord: new Float32Array(N), h: new Float32Array(N), dep: new Float32Array(N),
      head: new Int32Array(nx * nz).fill(-1), next: new Int32Array(N), partner: new Int32Array(N).fill(-1),
      shiftX: new Float32Array(N), shiftZ: new Float32Array(N),
      promoted: 0, react: false, px: 1e9, pz: 1e9,
      way: nx * nz > 65535 ? new Uint32Array(N * NODES) : new Uint16Array(N * NODES), go: new Int8Array(N).fill(-1), nw: new Uint8Array(N), look: new Int32Array(N), gear: new Float32Array(N), out: new Uint8Array(N), ux: new Float32Array(N), uz: new Float32Array(N), mv: new Uint8Array(N), held: new Float32Array(320), PS: null, offT: 0, here: !m.arrS || m.size >= m.total && m.arrT <= 0, adv: 0, heat: -1, drawT: 0, dirty: true, moving: 0, live: 0, cam: { x: 1e9, y: 0, z: 1e9, fx: 0, fz: 0 }, layer: null, gone: false };
  }
  function cellOf(G, x, z) { const a = Math.floor((x - G.x0) / CELL), b = Math.floor((z - G.z0) / CELL); return a < 0 || b < 0 || a >= G.nx || b >= G.nz ? -1 : b * G.nx + a; }
  function flood(G, from) {
    const D = new Int16Array(G.nx * G.nz).fill(-1), Q = new Int32Array(G.nx * G.nz); let h = 0, t = 0;
    for (let i = 0; i < from.length; i++) if (from[i] >= 0 && !G.occ[from[i]] && D[from[i]] < 0) { D[from[i]] = 0; Q[t++] = from[i]; }
    while (h < t) {
      const q = Q[h++], a = q % G.nx, d = D[q] + 1;
      if (a > 0 && !G.occ[q - 1] && D[q - 1] < 0) { D[q - 1] = d; Q[t++] = q - 1; }
      if (a < G.nx - 1 && !G.occ[q + 1] && D[q + 1] < 0) { D[q + 1] = d; Q[t++] = q + 1; }
      if (q >= G.nx && !G.occ[q - G.nx] && D[q - G.nx] < 0) { D[q - G.nx] = d; Q[t++] = q - G.nx; }
      if (q + G.nx < D.length && !G.occ[q + G.nx] && D[q + G.nx] < 0) { D[q + G.nx] = d; Q[t++] = q + G.nx; }
    }
    return D;
  }
  // a few hundred places a frame: the first ones are the nearest behind the crowd that walks
  // A hash of occupied places keeps shoulders apart. Check just nine grid
  // cells at placement time. No all-pairs separation pass in the frame loop.
  function crowded(e, x, z, c) {
    const nx = e.G.nx;
    for (let b = c - nx; b <= c + nx; b += nx) for (let a = b - 1; a <= b + 1; a++) {
      for (let i = e.head[a]; i >= 0; i = e.next[i]) {
        const dx = e.x[i] - x, dz = e.z[i] - z;
        if (dx * dx + dz * dz < 0.43 * 0.43) return true;
      }
    }
    return false;
  }
  function places(e) {
    const m = e.m, G = e.G, D = G.out; if (!D) { e.k = e.N; return; }
    for (let left = SLICE; left > 0 && e.k < e.N; left--) {
      // Each place owns a distinct rank. Only the people beyond this
      // device's budget thin out toward the back of a large gathering.
      const j = e.k++, t0 = (j + 0.5) / e.N;
      const k = e.K0 + j + Math.floor((e.K1 - e.K0 - e.N) * t0 * t0 * t0);
      for (let t = 0; t < 7; t++) {
        const a = H.h01(j, m.seed, 402 + t * 40) * Math.PI, rr = H.PER * Math.sqrt(k * (0.86 + H.h01(j, m.seed, 403 + t * 40) * 0.28)), lx = Math.cos(a) * rr * e.sa, lz0 = -Math.sin(a) * rr / e.sa - 0.4, lz = lz0 + H.bow(m, lx, lz0);
        const x = m.at.x + lx * e.fz + lz * e.fx, z = m.at.z - lx * e.fx + lz * e.fz, c = cellOf(G, x, z);
        if (c < 0 || G.occ[c] || D[c] < 0 || crowded(e, x, z, c)) continue;
        // his way out, from his own feet, a point every three cells
        const i = e.n; let q = c, w = 0, d = D[c], len = 0, px = x, pz = z;
        for (let s = 0; w < NODES && d > 0; s++) {
          const o = (j + s) & 3; let b = -1;
          for (let u = 0; u < 4; u++) { const side = (u + o) & 3, v = q + (side === 0 ? -1 : side === 1 ? 1 : side === 2 ? -G.nx : G.nx); if (v >= 0 && v < D.length && D[v] >= 0 && D[v] < d && Math.abs(v % G.nx - q % G.nx) < 2) { b = v; break; } }
          if (b < 0) break; q = b; d = D[b];
          if (s % 3 === 2) { const nx0 = cx(G, q, j), nz0 = cz(G, q, j); len += Math.hypot(nx0 - px, nz0 - pz); px = nx0; pz = nz0; e.way[i * NODES + w++] = q; }
        }
        if (!w) continue;
        e.next[i] = e.head[c]; e.head[c] = i;
        e.x[i] = x; e.z[i] = z; e.y[i] = H.floorAt(x, z); e.nw[i] = w; e.len[i] = len; e.ord[i] = k; e.dep[i] = Math.max(0, -lz - 0.8); e.h[i] = m.face + (H.h01(j, m.seed, 405) - 0.5) * 0.7;
        // A few arrive with a friend. Pair within the same unobstructed
        // cell, at conversational distance and on the same level.
        if (H.h01(i, m.seed, 590) < 0.21) {
          for (let who = e.next[i]; who >= 0; who = e.next[who]) {
            if (e.partner[who] >= 0 || Math.abs(e.y[i] - e.y[who]) > 0.3) continue;
            const dx = x - e.x[who], dz = z - e.z[who], d2 = dx * dx + dz * dz;
            if (d2 < 0.55 || d2 > 1.7) continue;
            e.partner[i] = who; e.partner[who] = i; break;
          }
        }
        const A = m.agents, r = A.length ? A[(H.h01(j, m.seed, 406) * A.length) | 0] : -1; e.look[i] = r >= 0 && H.S.look[r] >= 0 ? H.S.look[r] : 0; e.gear[i] = r >= 0 ? H.S.gear[r] : 0;
        e.s[i] = e.here && k >= m.cap && k < m.size ? 0 : len; e.n++; e.dirty = true;
        break;
      }
    }
  }
  // (each his own line through a cell, or they would go in single file)
  function cx(G, q, j) { return G.x0 + (q % G.nx + 0.2 + H.h01(j, 7, 411) * 0.6) * CELL; }
  function cz(G, q, j) { return G.z0 + (((q / G.nx) | 0) + 0.2 + H.h01(j, 8, 411) * 0.6) * CELL; }
  const _p = { x: 0, z: 0, dx: 0, dz: 0 };
  // where he is when he is `s` metres from his place, and which way that is from there
  function along(e, i, s) {
    let px = e.x[i], pz = e.z[i];
    for (let w = 0; w < e.nw[i]; w++) {
      const q = e.way[i * NODES + w], nx = cx(e.G, q, i), nz = cz(e.G, q, i), d = Math.hypot(nx - px, nz - pz) || 1e-6;
      if (s <= d || w === e.nw[i] - 1) { const t = Math.min(1, s / d); _p.x = px + (nx - px) * t; _p.z = pz + (nz - pz) * t; _p.dx = (nx - px) / d; _p.dz = (nz - pz) / d; return _p; }
      s -= d; px = nx; pz = nz;
    }
    _p.x = px; _p.z = pz; _p.dx = _p.dz = 0; return _p;
  }

  /* The other crowd's side of the street is theirs: a line across it, a little our side of the middle. Who stands beyond it when
     they come does not go home and walk out between the two for it (the whole ground between them was people walking the same
     way, and nobody could tell there were two crowds): two of three draw back over the line among their own, as far behind it
     as they were before it and closer together, and look across (ux, uz: how far he has moved from his place). */
  function border(e) {
    const m = e.m, F = m.gone ? [] : H.rivalsOf(m); if (!F.length) return null;
    const o = F[0], ax = m.at.x + m.kc.x, az = m.at.z + m.kc.z, dx = o.at.x + o.kc.x - ax, dz = o.at.z + o.kc.z - az, d = Math.hypot(dx, dz) || 1;
    return { x: ax, z: az, ux: dx / d, uz: dz / d, at: Math.max(6, d * 0.5 - 7) };
  }
  const CUT = 0.2;
  function step(e, dt) {
    const m = e.m, B = border(e), over = m.gone || m.stage === "disperse", shy = !over && m.scareT > 0, off = over || shy, in_ = m.stage === "breach" || m.stage === "inside", P = H.player();
    const near = P && Math.hypot(P.x - e.ax, P.z - e.az) < SEEN + 120;
    // they close up behind those who have gone in, and step back with those in front when they are told to
    e.adv += Math.max(-1.6 * dt, Math.min(1.3 * dt, (in_ ? 26 : 0) - e.adv));
    // (it goes through them: whoever is far from it stands and looks a good while longer; and of a scare the far ones only talk)
    const F = m.fleeFrom, run = off && (m.flee || shy); e.offT = off ? e.offT + dt : 0; e.run = run; const v = (run ? RUN : WALK) * dt; let mv = 0, live = 0;
    const go0 = off; e.B = B;
    for (let i = 0; i < e.n; i++) {
      if (e.out[i]) continue;
      { let tx = 0, tz = 0; const q = B && !go0 ? (e.x[i] - B.x) * B.ux + (e.z[i] - B.z) * B.uz - B.at : -1;
        if (q > 0) { if (!e.mv[i]) { const f = -(q * (1.35 + 0.5 * H.h01(i, 11, 415)) + 1.5), c = H.h01(i, 10, 415) < 0.66 ? cellOf(e.G, e.x[i] + B.ux * f, e.z[i] + B.uz * f) : -1; e.mv[i] = c >= 0 && !e.G.occ[c] && e.G.out && e.G.out[c] >= 0 ? 1 : 2; }
          if (e.mv[i] === 1) { const f = -(q * (1.35 + 0.5 * H.h01(i, 11, 415)) + 1.5); tx = B.ux * f; tz = B.uz * f; } } else if (!B) e.mv[i] = 0;
        const wx = tx - e.ux[i], wz = tz - e.uz[i], d = wx || wz ? Math.sqrt(wx * wx + wz * wz) : 0;
        if (d > 0.01) { const st = near && e.s[i] < e.len[i] ? Math.min(1, WALK * (0.85 + H.h01(i, 3, 407) * 0.5) * dt / d) : 1; e.ux[i] += wx * st; e.uz[i] += wz * st; mv++; } }
      let go = off; if (off) { const d = F ? Math.hypot(e.x[i] - F.x, e.z[i] - F.z) : 60 * H.h01(i, 2, 407); go = e.offT > d / (run ? 14 : 6) + H.h01(i, 1, 407) * (run ? 2.2 : 14) && !(shy && d > 130); }
      const want = !go && e.ord[i] < m.size && e.ord[i] >= m.cap && !(B && e.mv[i] !== 1 && (e.x[i] - B.x) * B.ux + (e.z[i] - B.z) * B.uz > B.at), g = want ? 0 : e.len[i];
      if (e.s[i] === g) { if (want) live++; continue; }
      // (nobody near enough to see anybody walk: they are there, or they are not)
      if (!near) { e.s[i] = g; if (want) live++; continue; }
      const k = v * (0.85 + H.h01(i, 3, 407) * 0.35); e.go[i] = e.s[i] > g ? -1 : 1; e.s[i] = e.s[i] > g ? Math.max(g, e.s[i] - k) : Math.min(g, e.s[i] + k); mv++; live++;
    }
    if (e.moving && !mv) e.dirty = true;   // retire walking clips on the final step
    e.moving = mv; e.live = live;
  }
  // what they do with their arms: how angry it is, and it goes through them, not over all of them at once
  const HOT = [0.04, 0.2, 0.52, 0.8];
  function draw(e) {
    const m = e.m, GP = CBZ.crowdGPU; if (!GP || !GP.ok()) return;
    if (!e.layer) e.layer = GP.layer({ name: "rest:" + e.id, cap: e.N, maxDraw: SEEN, near: PHONE ? 5 : 18, mid: PHONE ? 32 : 180 });      // (a whole body is seventeen thousand triangles, and a thousand of them stand in front of these: page, r74, four and a half million at the microphone)
    const Q = e.layer, P = H.player(), C = CBZ.camera && CBZ.camera.position, cam = e.cam, cl = clips();
    cam.x = C ? C.x : P ? P.x : 0; cam.y = C ? C.y : 1.6; cam.z = C ? C.z : P ? P.z : 0;
    const back = m.gone ? 0 : m.back || 0;      // (each one's phase is his own; the card moves it on)
    e.px = P ? P.x : 1e9; e.pz = P ? P.z : 1e9; e.py = P ? P.y : 0;
    e.react = false; e.inEarshot = false;
    const accessible = P && !H.keepOut(m, P.x, P.z).moved;
    Q.begin(); let nb = 0, admissions = PHONE ? 1 : 3;
    for (let i = 0; i < e.n; i++) {
      const s = e.s[i]; if (e.out[i] || s >= e.len[i] - 0.01 && e.len[i] > 0) continue;
      const r = H.h01(i, 5, 408), k = 0.85 + H.h01(i, 6, 409) * 0.3; let x, z, yaw = e.h[i], c = cl.idle, rate = k / c.period, vx = 0, vz = 0;
      if (s > 0) {
        const q = along(e, i, s), to = e.go[i], sp = (e.run ? RUN : WALK) * (0.85 + H.h01(i, 3, 407) * 0.35); x = q.x + e.ux[i]; z = q.z + e.uz[i]; vx = q.dx * to * sp; vz = q.dz * to * sp; yaw = Math.atan2(vx, vz);
        c = sp > 2.6 ? cl.run : GP.walkOf(e.look[i]); rate = c.radPerM ? sp * c.radPerM / 6.2832 : 1 / c.period;
      } else {
        const d = Math.min(e.adv, e.dep[i]) - back; x = e.x[i] + e.fx * d + e.ux[i]; z = e.z[i] + e.fz * d + e.uz[i];
        let far = 0;
        if (e.B) {
          const B = e.B, q = e.mv[i] === 1 ? (e.x[i] - B.x) * B.ux + (e.z[i] - B.z) * B.uz - B.at : 0, f = q > 0 ? -(q * (1.35 + 0.5 * H.h01(i, 11, 415)) + 1.5) : 0; far = Math.hypot(B.ux * f - e.ux[i], B.uz * f - e.uz[i]);
          if (far <= 0.05 && (x - B.x) * B.ux + (z - B.z) * B.uz > B.at - 22) yaw = Math.atan2(B.ux, B.uz) + (H.h01(i, 12, 415) - 0.5) * 0.5;      // (those near the line look across it)
          else if (far > 0.05) { const sp = WALK * (0.85 + H.h01(i, 3, 407) * 0.5); vx = -B.ux * sp; vz = -B.uz * sp; }
        } else if ((e.ux[i] || e.uz[i]) && Math.hypot(e.ux[i], e.uz[i]) > 0.05) { far = Math.hypot(e.ux[i], e.uz[i]); const sp = WALK * (0.85 + H.h01(i, 3, 407) * 0.5); vx = -e.ux[i] / far * sp; vz = -e.uz[i] / far * sp; }
        if (far > 0.05) { yaw = Math.atan2(vx, vz); c = GP.walkOf(e.look[i]); rate = Math.hypot(vx, vz) * c.radPerM / 6.2832; } else
        if (r > 0.45 && r < 0.59 && m.slogans) { c = cl.sign; rate = k / c.period; } else if (r < e.heat * 0.72 * 0.45 || r > 0.59 && r < 0.59 + e.heat * 0.3) { c = cl.fist; rate = k / c.period; } else if (r > 1 - e.heat * 0.18) { c = cl.cheer; rate = k / c.period; } else { c = cl.stand[(H.h01(i, 7, 413) * cl.stand.length) | 0]; rate = k / c.period; }
      }
      const friend = e.partner[i];
      if (friend >= 0 && !s && !e.B && !e.out[friend] && !e.s[friend] &&
          !e.run && m.stage !== "disperse" && !e.adv && !m.hush &&
          c !== cl.sign && c !== cl.fist && c !== cl.cheer) {
        const fx = e.x[friend] - e.x[i], fz = e.z[friend] - e.z[i];
        const facing = Math.atan2(fx, fz);
        const pair = Math.min(i, friend), period = 3 + pair % 4;
        const speaker = (i < friend) === ((Math.floor((e.clock + pair) / period) & 1) === 0);
        yaw = facing + (speaker ? 0.14 : -0.24);
        c = speaker ? cl.talk : cl.stand[1]; rate = k / c.period;
      }
      const scale = 0.955 + 0.09 * H.h01(i, 8, 414), girth = 0.95 + 0.16 * H.h01(i, 9, 414);
      const dx = x - e.px, dz = z - e.pz, d2 = dx * dx + dz * dz;
      const close = d2 < 25 && accessible && (P.y == null || Math.abs(P.y - e.y[i]) < 2) &&
        !CBZ.wallBetween?.(P.x, P.z, x + e.shiftX[i], z + e.shiftZ[i], e.y[i] + 1.15);
      if (close) e.inEarshot = true;
      if (close || e.shiftX[i] || e.shiftZ[i]) {
        const sx = e.shiftX[i], sz = e.shiftZ[i];
        if (close && d2 < 6.25 && admissions && H.promote && !m.far && !m.gone &&
            !s && m.stage !== "disperse" && !(m.scareT > 0) &&
            !H.keepOut(m, x + sx, z + sz).moved) {
          if (H.promote(m, x + sx, e.y[i], z + sz, yaw, e.look[i], e.gear[i], scale, girth)) {
            admissions--; e.out[i] = 1; e.promoted++; e.live--; e.react = true; continue;
          }
          admissions = 0;
        }
        let tx = 0, tz = 0;
        if (close) {
          const d = Math.sqrt(d2), space = ROOM + r * 0.25;
          if (d < space) {
            const push = space - d;
            tx = (d ? dx / d : Math.sin(yaw)) * push;
            tz = (d ? dz / d : Math.cos(yaw)) * push;
            const cell = cellOf(e.G, x + tx, z + tz);
            if (cell < 0 || e.G.occ[cell] || e.G.out[cell] < 0) tx = tz = 0;
          }
          // Those closest turn fully. A few farther back glance over a shoulder.
          if (!s && !vx && !vz && !e.B && d < 2.2 + r * 2.8) {
            const angle = Math.atan2(-dx - sx, -dz - sz) - yaw;
            yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, (2.2 + r * 2.8 - d) * 0.62);
            if (d < 2.1 && c !== cl.sign) { c = cl.talk; rate = k / c.period; }
          }
        }
        const ax = tx - sx, az = tz - sz, travel = Math.sqrt(ax * ax + az * az);
        const amount = travel ? Math.min(1, (tx || tz ? 0.34 : 0.18) / travel) : 1;
        e.shiftX[i] = amount === 1 ? tx : sx + ax * amount;
        e.shiftZ[i] = amount === 1 ? tz : sz + az * amount;
        x += e.shiftX[i]; z += e.shiftZ[i];
        if (travel > 0.01) {
          e.react = true;
          if (!s && c !== cl.sign) { c = GP.walkOf(e.look[i]); rate = Math.min(1.7, travel / CUT) * c.radPerM / 6.2832; }
        }
      }
      const li = Q.add(x, e.y[i], z, yaw, e.look[i], c.index, H.h01(i, 4, 412), rate, scale, vx, vz, e.gear[i], 0, i, 0, girth);
      if (c === cl.sign && li >= 0) { const o = nb++ * 5; if (o + 5 > e.held.length) { const b = new Float32Array(Math.max(320, e.held.length * 2)); b.set(e.held); e.held = b; } e.held[o] = i; e.held[o + 1] = x; e.held[o + 2] = z; e.held[o + 3] = yaw; e.held[o + 4] = li; }
    }
    Q.commit(cam);
    if (H.boards && H.boards.begin(e)) { for (let k = 0; k < nb; k++) { const o = k * 5, i = e.held[o] | 0; if (Q.shown[e.held[o + 4] | 0]) H.boards.at(i, e.held[o + 1], e.y[i], e.held[o + 2], e.held[o + 3], (GP.lookOf(e.look[i]) || {}).build === "f" ? 1 : 0); } H.boards.end(); }
    e.dirty = false; e.dx = cam.x; e.dz = cam.z;
  }
  let CLP = null;
  function clips() { return CLP || (CLP = { idle: CBZ.crowdGPU.clip("idle"), talk: CBZ.crowdGPU.clip("talk"), fist: CBZ.crowdGPU.clip("fist"), cheer: CBZ.crowdGPU.clip("cheer"), sign: CBZ.crowdGPU.clip("sign"), stand: ["idle", "waitEasy", "waitPockets", "waitFolded", "waitEasy", "talk"].map(function (q) { return CBZ.crowdGPU.clip(q); }), walk: CBZ.crowdGPU.clip("walk"), run: CBZ.crowdGPU.clip("run") }); }
  function drop(e) { if (e.layer) e.layer.dispose(); e.layer = null; }

  function tick(mobs, dt, hooks) {
    H = hooks;
    for (let i = 0; i < mobs.length; i++) { const m = mobs[i]; if (m && m.rest && !m._rest && m.full > m.cap && m.agents.length > 40) { m._rest = plan(m); L_.push(m._rest); } }
    for (let k = L_.length - 1; k >= 0; k--) {
      const e = L_[k], m = e.m; if (e.todo.length) { if (!m.gone) { e.todo.shift()(); continue; } e.todo.length = 0; }
      if (e.k < e.N && !m.gone) {
        places(e);
        if (e.k >= e.N) e.head = e.next = null;
      }
      e.drawT += dt; if (e.drawT < CUT) continue; const T = e.drawT; e.drawT = 0;
      e.clock = (e.clock || 0) + T;
      const a0 = e.adv, b0 = e.back || 0; step(e, T);
      const want = HOT[Math.min(3, m.mood | 0)] * (m.hush > 0 ? 0.1 : 1), h0 = e.heat; e.heat = e.heat < 0 ? want : e.heat + Math.max(-0.12 * T, Math.min(0.12 * T, want - e.heat)); e.back = m.back || 0;
      if (m.gone && !e.live) { drop(e); L_.splice(k, 1); m._rest = null; continue; }
      const C = CBZ.camera && CBZ.camera.position; if (!C) continue;
      const far = Math.hypot(C.x - e.ax, C.z - e.az) > SEEN + 60;
      if (far) { if (e.layer && e.shown) { e.layer.clear(); e.shown = false; e.dirty = true; } continue; }
      // Leave the resting buffers alone when far from the player.
      const P = H.player();
      const approached = P && Math.abs(P.x - e.ax) < 260 && Math.abs(P.z - e.az) < 260 &&
        (Math.abs(P.x - e.px) > 0.38 || Math.abs(P.z - e.pz) > 0.38 || Math.abs(P.y - e.py) > 0.5);
      // When close enough to see the exchange, occasionally swap speakers.
      const beat = Math.floor(e.clock / 1.5), exchange = e.beat !== beat && e.inEarshot;
      e.beat = beat;
      if (exchange || e.dirty || e.react || approached || e.moving || a0 !== e.adv || b0 !== e.back || Math.abs(h0 - e.heat) > 1e-4 || Math.hypot(C.x - e.dx, C.z - e.dz) > Math.max(1.2, Math.hypot(C.x - e.ax, C.z - e.az) * 0.04)) { draw(e); e.shown = true; }
    }
  }

  /* wake(x, z, R): something falls there. Whoever of them stands within R becomes a row of his crowd's own group in the store,
     where he stands, as he stands, and the store does with him what it does with everybody. How many (as many as there is room for) */
  function wake(x, z, R) {
    const ST = CBZ.crowds; let n = 0; if (!ST || !H) return 0; const S = ST.S, most = CBZ.deviceClass === "phone" ? 260 : 1600;
    for (const e of L_) {
      const m = e.m; if (!m.G || m.gone || Math.hypot(e.ax - x, e.az - z) > R + 260) continue;
      for (let i = 0; i < e.n && n < most; i++) {
        if (e.out[i] || e.s[i] > 0) continue; const f = Math.min(e.adv, e.dep[i]) - (m.back || 0), px = e.x[i] + e.fx * f + e.ux[i] + e.shiftX[i], pz = e.z[i] + e.fz * f + e.uz[i] + e.shiftZ[i]; if ((px - x) * (px - x) + (pz - z) * (pz - z) > R * R) continue;
        const r = m.G.add(px, e.y[i], pz, e.h[i], e.look[i], "waitEasy", H.h01(i, 4, 412), 0.25, { scale: 0.955 + 0.09 * H.h01(i, 8, 414) }); if (r < 0) return n;
        S.own[r] = 0; S.gear[r] = e.gear[i]; S.girth[r] = 0.95 + 0.16 * H.h01(i, 9, 414); e.out[i] = 1; e.dirty = true; n++;
      }
    }
    return n;
  }

  CBZ.crowdRest = {
    tick: tick, wake: wake,
    count: function (id) { for (let i = 0; i < L_.length; i++) if (L_[i].id === id) return L_[i].live; return 0; },
    clear: function () { for (let i = 0; i < L_.length; i++) { drop(L_[i]); L_[i].m._rest = null; } L_.length = 0; },
    audit: function () { return L_.map(function (e) { return { id: e.id, places: e.n, looked: e.k, of: e.N, live: e.live, promoted: e.promoted, moving: e.moving, heat: +e.heat.toFixed(2), adv: +e.adv.toFixed(1), grid: e.G.nx + "x" + e.G.nz, drawn: e.layer ? e.layer.drawn.slice(1) : null }; }); },
    _list: L_,
  };
})();
