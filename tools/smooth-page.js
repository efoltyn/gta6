/* tools/smooth-page.js — DOES WHOEVER IS FAR OFF MOVE SMOOTHLY? Reads what is DRAWN, not what is simulated.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "device=phone&frontier=1" --file tools/smooth-page.js --var __sm --scenes street,highway,street:uneven,highway:uneven --tries 500

     street    in Rivergate's main street, looking along it
     highway   at the coach stop, looking along the highway
     avenue    (without frontier=1) the longest street of the city
     walk      down the footway through the people: who turns from a crowd member into a body, and back
     :30 (the default, a phone's frame), :60, :24, :uneven (33 33 50 33 17 33 ms, as a phone really has them)

   240 frames one after another. For every car and person within 500 m that the camera sees, the place it is
   drawn at in each: a pooled car's instance, a pooled figure's, a crowd member as the shader carries it on,
   or a group's own matrix. Then, by kind and distance, and the worst first:
     px      how far, in pixels of this screen, it stands from where a smooth motion would have it (the mean
             of its worst tenth; under 1 nobody sees it)
     jump    its largest step against its middle one;  still  of its frames, the share it did not move in
             though it moves;  back  steps backwards, and the largest in cm;  turn  the largest turn in a frame
     gone / came   how many vanished or appeared in plain view, and how near;  handed  a crowd member and
             the body that takes its place: how far apart they stood
   Returns JSON. The picture is the view it was measured in. */
(async () => {
  const C = window.CBZ, P = C.player, [where, pace] = String(window.__sm || "street").split(":"), out = { scene: where, pace: pace || "30", device: C.deviceClass || "?" }, end = (o) => JSON.stringify(Object.assign(out, o || {})), R0 = performance.now.bind(performance), T0 = R0();
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  const DT = pace === "60" ? [1 / 60] : pace === "24" ? [1 / 24] : pace === "uneven" ? [0.033, 0.033, 0.050, 0.033, 0.017, 0.033] : [1 / 30], A = C.city.arena, F = C.frontier, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0);
  C.CONFIG.CONTROLS_CARD = false; if (C.controls && C.controls.hide) C.controls.hide(); if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); if (C.dayPhase) C.dayPhase(0.3); C.game.wanted = 0;
  // THE CLOCK RUNS WITH THE FRAMES. The crowd is carried on by performance.now(); a page that is stepped would show it a clock of its own
  let vt = R0(), rs = R0(), last = vt; const now = performance.now; performance.now = () => (last = Math.max(last, vt + (R0() - rs) * 0.05)); const draw = () => { try { if (C.renderFrame) C.renderFrame(); } catch (e) {} };
  const clock = () => (C.crowdGPU && C.crowdGPU.time ? C.crowdGPU.time() : performance.now() / 1000);                 // (the clock the card carries the crowd on by)
  let fi = 0; const frame = () => { const dt = DT[fi++ % DT.length]; vt = Math.max(vt + dt * 1000, last); rs = R0(); C.game.wanted = 0; if (P.hp != null) P.hp = P.maxHp || 100; C.stepSim(dt); draw(); return dt; };
  let bad = null; const res = [];
  try {
    // ---- where, and which way
    let eye, to; const road = () => { const L = (A.roads || []).filter((r) => r.len > 300 && !r.elevated && r.deckLo == null).sort((a, b) => b.len - a.len)[0], v = L.vertical, c = v ? L.z : L.x; return [v ? [L.x + L.w / 2 + 1.5, c - L.len * 0.2] : [c - L.len * 0.2, L.z + L.w / 2 + 1.5], v ? [L.x, c + L.len * 0.4] : [c + L.len * 0.4, L.z]]; };
    if ((where === "street" || where === "walk") && F && F.towns) { const T = F.towns.find((t) => /river/i.test(t.name)) || F.towns[0], L = T.layout, m = (L && L.main) || (L && L.lanes && L.lanes[0] && L.lanes[0].pts) || null; if (m && m.length > 3) { const i = Math.floor(m.length * 0.12), j = Math.min(m.length - 1, i + 14), a = (q) => (Array.isArray(q) ? q : [q.x, q.z]); eye = a(m[i]); to = a(m[j]); const dx = to[0] - eye[0], dz = to[1] - eye[1], l = Math.hypot(dx, dz) || 1; eye = [eye[0] + dz / l * 5.5, eye[1] - dx / l * 5.5]; } out.town = T.name; }
    if (where === "highway" && F) { const q = F.stop || { x: 648, z: -683 }, s = window.__smAt || [q.x - 6, q.z, q.x + 420, q.z - 14]; eye = [s[0], s[1]]; to = [s[2], s[3]]; }
    if (!eye) [eye, to] = road();
    const yaw = Math.atan2(-(to[0] - eye[0]), -(to[1] - eye[1])), walk = where === "walk" ? 1.6 : 0; let gone = 0; const stand = () => { const q = Math.min(1, gone / Math.hypot(to[0] - eye[0], to[1] - eye[1])); P.pos.x = eye[0] + (to[0] - eye[0]) * q; P.pos.z = eye[1] + (to[1] - eye[1]) * q; P.pos.y = Y(eye[0], eye[1]); if (C.cam) { C.cam.yaw = yaw; C.cam.pitch = 0.04; } };
    // (nobody is made in plain sight: look the other way first, until the street has filled)
    stand(); if (C.streamTick) try { C.streamTick(true); } catch (e) {} for (let i = 0; i < 150; i++) { stand(); if (C.cam) C.cam.yaw = yaw + Math.PI; frame(); if (i % 15 === 0) await new Promise((r) => setTimeout(r, 0)); } for (let i = 0; i < 60; i++) { stand(); frame(); if (i % 15 === 0) await new Promise((r) => setTimeout(r, 0)); }
    // ---- what is drawn
    const cut = new Map(); if (C.crowds && C.crowds._tap) C.crowds._tap((r, G, x, z, yw, vx, vz, turn) => { if (r < 0) { for (const [k, q] of cut) if (q.G === G) q.on = false; return; } let q = cut.get(r); if (!q) cut.set(r, (q = {})); q.G = G; q.on = true; q.x = x; q.z = z; q.yaw = yw; q.vx = vx; q.vz = vz; q.turn = turn || 0; q.t = clock(); });
    const cam = C.camera, W = innerWidth || 390, H = innerHeight || 760, v = new THREE.Vector3(), o = { x: 0, z: 0, yaw: 0, on: false }, f = H / 2 / Math.tan(((cam.fov || 60) * Math.PI) / 360), inView = (x, y, z) => { v.set(x, y + 1, z).project(cam); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; }, shown = (g) => { for (let q = g; q; q = q.parent) if (q.visible === false) return false; return !!g; };
    const T = new Map(), put = (id, kind, who, x, y, z, h) => { const d = Math.hypot(x - cam.position.x, z - cam.position.z); if (d > 500 || d < 4 || !inView(x, y, z)) return; let e = T.get(id); if (!e) T.set(id, (e = { id: id, kind: kind, who: who, n0: n, s: [] })); if (e.kind !== kind) e.kinds = (e.kinds || 0) + 1; e.kind = kind; e.s.push([n, x, z, h, d]); };
    const world = (g) => { const m = g.matrixWorld.elements; return [m[12], m[13], m[14], Math.atan2(m[8], m[10])]; };
    let n = 0; const N = window.__smN || 240, dts = [];
    const read = () => {
      cam.updateMatrixWorld();
      for (const c of C.cityCars || []) { if (!c || !c.pos || c.player || !c.group || !c.group.parent) continue; const id = c._smId || (c._smId = "c" + (C._smSeq = (C._smSeq || 0) + 1)), rec = c._proxyRec, base = c._emergency || c.state ? "unit" : c._routeDrive ? "route car" : c.ai ? "car" : "still car"; if (c._proxy && rec) { if (rec.exact && rec.entries[0] && rec.entries[0].m) { const m = rec.entries[0].m; put(id, base + " (pool)", c.model && c.model.name, m[12], 0, m[14], c.heading); } else put(id, base + " (pool)", c.model && c.model.name, rec.cx, rec.cy || 0, rec.cz, rec.ph); } else if (shown(c.group)) { const m = world(c.group); put(id, base, c.model && c.model.name, m[0], m[1], m[2], m[3]); } }
      for (const L of [C.cityPeds, C.cityCops, C.cityMedics]) for (const p of L || []) { if (!p || !p.group || p.inCar || p._npcAttached || !shown(p.group)) continue; const id = p._smId || (p._smId = "p" + (C._smSeq = (C._smSeq || 0) + 1)), k = L === C.cityMedics ? "medic" : p.kind === "cop" ? "cop" : "body", q = C.pedPoolAt && C.pedPoolAt(p.group, o); if (q) { if (q.on) put(id, k + " (pool)", p.name || p.job, q.x, p.pos.y || 0, q.z, q.yaw); } else { const m = world(p.group); put(id, k, p.name || p.job, m[0], m[1], m[2], m[3]); } }
      const t = clock(), S = C.crowds && C.crowds.S; for (const [r, q] of cut) if (q.on && (!S || !S.drawn || S.drawn[r])) { const a = Math.min(0.6, Math.max(0, t - q.t)); put("w" + r, "walker", "row " + r, q.x + q.vx * a, S && S.y ? S.y[r] : 0, q.z + q.vz * a, q.yaw + q.turn * Math.min(0.15, a)); }
      for (const [k, L] of [["dog", C.cityDogs], ["animal", C.cityAnimals], ["animal", C.cityWildlife]]) for (const p of Array.isArray(L) ? L : []) { const g = p && (p.group || p.mesh); if (!g || !g.matrixWorld || !shown(g)) continue; const m = world(g); put(p._smId || (p._smId = "a" + (C._smSeq = (C._smSeq || 0) + 1)), k, p.kind || p.species || "", m[0], m[1], m[2], m[3]); }
    };
    for (n = 0; n < N; n++) { gone += walk / 30; stand(); dts.push(frame()); read(); if (n % 20 === 0) await new Promise((r) => setTimeout(r, 0)); }
    if (C.crowds && C.crowds._tap) C.crowds._tap(null);
    // ---- how smooth was it
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), mid = (L) => { const q = L.slice().sort((a, b) => a - b); return q.length ? q[q.length >> 1] : 0; }, ends = { gone: [], came: [] };
    for (const e of T.values()) {
      const s = e.s; if (s[s.length - 1][0] < N - 2) ends.gone.push([s[s.length - 1], e]); if (s[0][0] > 1) ends.came.push([s[0], e]); if (s.length < 12) continue;
      const sp = [], px = []; let back = 0, backMax = 0, turn = 0, still = 0; for (let i = 1; i < s.length; i++) { if (s[i][0] !== s[i - 1][0] + 1) continue; sp.push(Math.hypot(s[i][1] - s[i - 1][1], s[i][2] - s[i - 1][2]) / dts[s[i][0]]); turn = Math.max(turn, Math.abs(wrap(s[i][3] - s[i - 1][3]))); }
      const m = sp.reduce((a, b) => a + b, 0) / (sp.length || 1); if (m < 0.35) continue;                                     // (he stands)
      // where the frames before and after put him, at the time of this one
      for (let i = 1; i + 1 < s.length; i++) { if (s[i + 1][0] !== s[i - 1][0] + 2) continue; const a = dts[s[i][0]], b = dts[s[i + 1][0]], k = a / (a + b), ex = s[i][1] - (s[i - 1][1] + (s[i + 1][1] - s[i - 1][1]) * k), ez = s[i][2] - (s[i - 1][2] + (s[i + 1][2] - s[i - 1][2]) * k); px.push((Math.hypot(ex, ez) / s[i][4]) * f); }
      for (let i = 1; i < s.length; i++) { const j = Math.max(0, i - 15), l = Math.min(s.length - 1, i + 15), dx = s[l][1] - s[j][1], dz = s[l][2] - s[j][2], q = Math.hypot(dx, dz); if (q < 0.2) continue; const a = ((s[i][1] - s[i - 1][1]) * dx + (s[i][2] - s[i - 1][2]) * dz) / q; if (a < -0.004) { back++; backMax = Math.max(backMax, -a); } if (a < q / (l - j) * 0.12) still++; }
      px.sort((a, b) => b - a); const w = px.slice(0, Math.max(1, Math.ceil(px.length / 10))), d = mid(s.map((q) => q[4]));
      res.push({ kind: e.kind, who: e.who, m: Math.round(d), px: +(w.reduce((a, b) => a + b, 0) / w.length).toFixed(1), speed: +m.toFixed(1), jump: +(Math.max(...sp) / (mid(sp.filter((q) => q > 0.05)) || 1)).toFixed(1), still: Math.round((still / s.length) * 100), back: back, backCm: Math.round(backMax * 100), turn: Math.round(turn * 57.3), frames: s.length, kinds: e.kinds || 0 });
    }
    const near = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]), used = new Set(), handed = []; for (const [q, e] of ends.gone) { let best = null, bd = 2.5; for (const [w, k] of ends.came) if (!used.has(k) && k !== e && Math.abs(w[0] - q[0]) < 4) { const d = near(w, q); if (d < bd) { bd = d; best = [w, k]; } } if (best) { used.add(best[1]); used.add(e); handed.push({ from: e.kind, to: best[1].kind, cm: Math.round(bd * 100), m: Math.round(q[4]) }); } }
    const left = (L) => { const q = L.filter(([w, e]) => !used.has(e) && inMid(w)).map(([w, e]) => ({ kind: e.kind, m: Math.round(w[4]) })); return { n: q.length, nearest: q.sort((a, b) => a.m - b.m).slice(0, 5) }; }, inMid = (w) => { v.set(w[1], Y(w[1], w[2]) + 1, w[2]).project(cam); return Math.abs(v.x) < 0.9; };
    const B = [[0, 40], [40, 80], [80, 150], [150, 300], [300, 500]], table = []; for (const k of [...new Set(res.map((r) => r.kind))]) for (const [a, b] of B) { const L = res.filter((r) => r.kind === k && r.m >= a && r.m < b); if (!L.length) continue; const top = L.slice().sort((x, y) => y.px - x.px); table.push({ kind: k, m: a + "-" + b, n: L.length, px: mid(L.map((r) => r.px)), worst: top[0].px, jump: mid(L.map((r) => r.jump)), still: mid(L.map((r) => r.still)), back: L.reduce((s, r) => s + r.back, 0), turn: Math.max(...L.map((r) => r.turn)) }); }
    table.sort((a, b) => b.px - a.px); res.sort((a, b) => b.px - a.px); handed.sort((a, b) => b.cm - a.cm);
    Object.assign(out, { frames: N, at: eye.map(Math.round), looks: to.map(Math.round), screen: [W, H], moving: res.length, seen: T.size, over1px: res.filter((r) => r.px > 1).length, table: table, worst: res.slice(0, 16), handed: handed.slice(0, 6), gone: left(ends.gone), came: left(ends.came) });
  } catch (e) { bad = String((e && e.stack) || e).slice(0, 400); } finally { performance.now = now; if (C.crowds && C.crowds._tap) C.crowds._tap(null); }
  if (bad) out.err = bad; out.realSeconds = +((R0() - T0) / 1000).toFixed(1); return end();
})()
