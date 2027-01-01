/* ============================================================
   city/tsunami.js: THE SEA COMES ASHORE, in Gang City and in Frontier.

   ONE WATER FOR EVERY WORLD (2026-12-24). The city's tsunami was a level that
   rose and fell with a ruled line walking inland and a thirty-metre curl of
   its own in front of it. The island had long had the real thing: a shallow-
   water flow over its ground, round its houses and back. That is now this one
   too, and nothing here draws or floods anything by itself:

     world/tsunami_runup.js       the water on the land: runs up streets, piles
                                  before walls, fills hollows, runs back
     world/water_spec.js          the sea's sheet, which shows that flow while
                                  the sea is ashore (makeDisasterWaterMaterial,
                                  kind "city", worn by CBZ.citySea)
     world/tsunami_sheet.js       the flood as one sees it
     world/tsunami_spray.js       what it throws up against a wall
     world/tsunami_silt.js        where the water is brown
     world/tsunami_debris.js      what it carries
     world/tsunami_scene.js       the bared sea bed, the mud that stays

   This file is the SEA: how high it stands at the coast at each second, and
   how the city (cars, people, palms, light houses) meets the flow.

   THE CLOCK is the real one's, about ten times faster, in its proportions
   (refs: film/refs/tsunami.md). The sea goes out without a sound (20 s), lies
   there (5 s), a line stands on the horizon and comes in, slower the shallower
   it gets (about 25 s), breaks over the shore and goes on RISING behind its
   front for most of a minute, stands as a brown lake, and goes out as hard as
   it came. Ashore nothing is on a clock: the water goes as fast as its own
   depth and the ground let it, 3 to 9 m/s.

   SIZE. A magnitude is rolled per event off the run's seed: from 0.6 m over
   the promenade to 12 m; opts.peak (m), opts.mag (0..1), opts.waves pin it.

     CBZ.cityTsunami(opts)     start one (false: CBZ.cityTsunamiWhy says why not)
     CBZ.cityTsunamiState()    phase, level, front, field, debris
     CBZ.cityTsunamiStop()     the sea is back at once
     CBZ.tsunamiAudit()
   Flags: TSUNAMI, TSUNAMI_AUTO, TSUNAMI_PERIOD (s between), TSUNAMI_PEAK,
   TSUNAMI_DRAW (numbers for every event when set off their default), and those
   the island's director reads too (declared here): TSU_DEBRIS, TSU_UNDERTOW,
   TSU_FACE_V2, TSU_SHOAL_V2, TSU_PACE_V2.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE, CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  const flag = (k, v) => { if (CFG[k] == null) CFG[k] = v; };
  flag("TSUNAMI", true); flag("TSUNAMI_AUTO", true); flag("TSUNAMI_PEAK", 5.4); flag("TSUNAMI_DRAW", -2.6); flag("TSUNAMI_PERIOD", 2400);
  flag("TSU_FACE_V2", true); flag("TSU_DEBRIS", true); flag("TSU_UNDERTOW", true); flag("TSU_SHOAL_V2", true); flag("TSU_PACE_V2", true);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const on = () => CFG.TSUNAMI !== false && !!CBZ.waterSurgeSet && !!CBZ.tsuRunup;
  const root = () => (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
  const restSea = () => (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48);
  const PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;

  let _roll = null;
  const roll = () => (_roll || (_roll = CBZ.seedStream ? CBZ.seedStream("tsunami") : Math.random))();

  // ---- THE GROUND THE WATER RUNS OVER -----------------------------------------
  /* The land without what bridges it (a highway deck is no river bed), the
     beach as it is drawn, the shelf as the swimmer finds it. */
  function groundAt(x, z) {
    let h = 0;
    const L = CBZ._cityGroundHeightProviders || [];
    for (let i = 0; i < L.length; i++) {
      const r = L[i];
      if (r.meta && /deck|bridge|ramp|highway/i.test(r.meta.name || "")) continue;
      const v = +r.fn(x, z) || 0;
      if (v > h) h = v;
    }
    return h;
  }
  function bedAt(x, z) {
    const by = CBZ.cityBeachBedY ? CBZ.cityBeachBedY(x, z) : null;
    const W = CBZ.waterField, s = W && W.shoreAt ? W.shoreAt(x, z) : 1;
    if (s >= 0) { const g = groundAt(x, z); return by != null && isFinite(by) && by < g ? by : g; }
    if (by != null && isFinite(by)) return Math.min(by, restSea());
    return restSea() - (CBZ.citySeaBedDepthAt ? CBZ.citySeaBedDepthAt(x, z) : Math.min(1.1 * -s, 1.1 - s * 0.075));
  }
  function blocksNear(cx, cz, half) {
    const A = CBZ.city && CBZ.city.arena, out = [];
    for (const lot of (A && A.lots) || []) {
      const b = lot && (CBZ.structure && CBZ.structure.boxOf ? CBZ.structure.boxOf(lot) : lot.building);
      if (!b || !(b.w > 0) || !(b.d > 0) || Math.abs(b.ox - cx) > half + 30 || Math.abs(b.oz - cz) > half + 30) continue;
      out.push({ x: b.ox, z: b.oz, w: b.w, d: b.d, yaw: b.yaw || 0, h: b.h, fallen: !!lot.demolished, ref: lot });
    }
    return out;
  }

  /* WHERE IT COMES IN: the shore nearest to him and the way the land lies
     there, taken over a hundred metres of coast and not off one point of it. */
  function landfall(px, pz) {
    const W = CBZ.waterField;
    if (!W || !W.shoreAt) return null;
    let x = px, z = pz, best = null;
    for (let r = 0; r <= 900 && !best; r += 12) for (let k = 0; k < (r ? 32 : 1); k++) {
      const a = k / 32 * 6.2832, qx = px + Math.sin(a) * r, qz = pz + Math.cos(a) * r;
      if ((W.shoreAt(qx, qz) < 0) !== (W.shoreAt(px, pz) < 0)) { best = { x: qx, z: qz }; break; }
    }
    if (!best) return null;
    x = best.x; z = best.z;
    let gx = 0, gz = 0;
    for (let k = 0; k < 32; k++) { const a = k / 32 * 6.2832, s = Math.sin(a), c = Math.cos(a), v = clamp(W.shoreAt(x + s * 60, z + c * 60), -60, 60) + clamp(W.shoreAt(x + s * 120, z + c * 120), -90, 90); gx += s * v; gz += c * v; }
    const l = Math.hypot(gx, gz);
    if (l < 1e-3) return null;
    const open = (d) => W.shoreAt(x - gx / l * d, z - gz / l * d);
    if (open(80) < -8 && open(160) < -8 && open(240) < -8) return { x, z, dx: gx / l, dz: gz / l, ax: gx / l, az: gz / l };
    return upriver(W, x - gx / l * 6, z - gz / l * 6, gx / l, gz / l);
  }
  /* A RIVER, A HARBOUR, A CANAL: no sea before him, but water that goes on. It
     comes up that way as a bore between the banks and over both of them. The
     water is followed in squares of sixteen metres (the city's harbour cut is
     34 m wide, and squares of forty never found the way through it) to the open
     sea, or, where it has none to be found, to its own far end. */
  function upriver(W, x0, z0, ax, az) {
    const Q = 16, OPEN = -190, MOST = 14000, seen = new Map(), key = (i, j) => (i + 4096) * 8192 + j + 4096, all = [];
    const wet = (i, j) => { const s = W.shoreAt(x0 + i * Q, z0 + j * Q); return s < -2 ? s : 0; };
    let q = [], found = -1;
    const push = (i, j, from, to) => { const k = key(i, j); if (seen.has(k)) return; const s = wet(i, j); seen.set(k, s ? all.length : -1); if (s) { to.push(all.length); all.push([i, j, from, s]); } };
    for (let r = 0; r <= 4 && !q.length; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) push(i, j, -1, q);
    if (!q.length) return null;
    while (q.length && found < 0 && all.length < MOST) {
      const next = [];
      for (const k of q) { const c = all[k]; if (c[3] < OPEN) { found = k; break; } push(c[0] + 1, c[1], k, next); push(c[0] - 1, c[1], k, next); push(c[0], c[1] + 1, k, next); push(c[0], c[1] - 1, k, next); }
      q = next;
    }
    const way = []; for (let k = found < 0 ? all.length - 1 : found; k >= 0; k = all[k][2]) way.push(all[k]);
    way.reverse();                                      // from him to the sea
    if (way.length * Q < 200) return null;               // (a pond)
    const p = (c) => ({ x: x0 + c[0] * Q, z: z0 + c[1] * Q }), mid = (c) => { const m = p(c); for (let n = 0, h = 12; n < 14; n++) { const g = [W.shoreAt(m.x + h, m.z) - W.shoreAt(m.x - h, m.z), W.shoreAt(m.x, m.z + h) - W.shoreAt(m.x, m.z - h)], e = Math.hypot(g[0], g[1]); if (e < 4) break; m.x -= g[0] / e * 5; m.z -= g[1] / e * 5; } return m; },      // (the middle of it, not its bank)
      a = mid(way[0]), b = mid(way[Math.min(way.length - 1, 18)]), l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
    return { x: a.x, z: a.z, dx: (a.x - b.x) / l, dz: (a.z - b.z) / l, ax, az, river: true, sea: found >= 0, way: way.length * Q, pts: way.map(p) };
  }

  /* THE FRONT GOES ROUND THE BEND. A ruled line would stand in every arm of a
     moat at once and come out of the far bank's houses. So in a river it is
     where the water has got to ALONG the water: every square of it has its way
     from where the bore comes into the field (s, 0 before him, less towards the
     sea), and the bore is all the squares of one s. */
  function course(F, L) {
    const n = F.n, N = n * n, T = new Float32Array(N).fill(1e9), forced = F.forced, inside = (p) => p.x > F.x0 + 6 && p.z > F.z0 + 6 && p.x < F.x0 + F.size - 6 && p.z < F.z0 + F.size - 6;
    const wet = (p) => { const i0 = Math.floor((p.x - F.x0) / F.cell), j0 = Math.floor((p.z - F.z0) / F.cell); for (let r = 0; r < 14; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = i0 + i, b = j0 + j; if (a > 0 && b > 0 && a < n - 1 && b < n - 1 && forced[b * n + a]) return b * n + a; } return -1; };
    let E = L.pts[0]; for (const p of L.pts) { if (!inside(p)) break; E = p; }
    const from = wet(E), him = wet(L); if (from < 0 || him < 0) return null;
    // the shortest way through the water, eight neighbours, a ring of buckets
    const buckets = new Map(), put = (k, t) => { T[k] = t; const b = Math.floor(t); let q = buckets.get(b); if (!q) buckets.set(b, q = []); q.push(k); }, c = F.cell, d = c * Math.SQRT2; put(from, 0);
    for (let b = 0, idle = 0; idle < 12 && b < 6000; b++) {
      const q = buckets.get(b); if (!q) { idle++; continue; } idle = 0;
      for (let m = 0; m < q.length; m++) { const k = q[m], t = T[k]; if (Math.floor(t) !== b) continue; const i = k % n, j = (k / n) | 0; if (i < 1 || j < 1 || i > n - 2 || j > n - 2) continue;
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { if (!x && !y) continue; const o = k + y * n + x, w = t + (x && y ? d : c); if (forced[o] && w < T[o] - 1e-3) put(o, w); } }
      buckets.delete(b);
    }
    const S0 = T[him]; if (S0 > 1e8) return null;
    const list = []; let last = 0; for (let k = 0; k < N; k++) if (forced[k] && T[k] < 1e8) { T[k] -= S0; if (T[k] > last) last = T[k]; list.push(k); }
    const ks = Int32Array.from(list), gx = new Float32Array(ks.length), gz = new Float32Array(ks.length), g = (k, o) => { const a = T[k + o], b = T[k - o], e = T[k]; return (a < 1e8 ? a : e) - (b < 1e8 ? b : e); };
    for (let m = 0; m < ks.length; m++) { const k = ks[m]; if (k < 2 * n || k >= N - 2 * n) continue; const x = g(k, 1), z = g(k, n), l = Math.hypot(x, z); if (l > 0.1) { gx[m] = x / l; gz[m] = z / l; } }
    // the middle line, for what rides in the front
    const at = new Int32Array(N).fill(-1); for (let m = 0; m < ks.length; m++) at[ks[m]] = m;
    const line = []; for (const p of L.pts) { const k = F.cellAt(p.x, p.z); if (k < 0 || !(T[k] < 1e8)) { if (line.length) break; continue; } line.unshift({ s: T[k], x: p.x, z: p.z }); }
    let q = { x: L.x, z: L.z };
    for (let e = 0; e < 70; e++) { const k = F.cellAt(q.x, q.z), m = k < 0 ? -1 : at[k]; if (m < 0 || !gx[m] && !gz[m]) break; q = { x: q.x + gx[m] * 8, z: q.z + gz[m] * 8 }; const r = F.cellAt(q.x, q.z); if (r < 0 || !(T[r] < 1e8)) break; line.push({ s: T[r], x: q.x, z: q.z }); }
    line.sort((a, b) => a.s - b.s);
    return { T, ks, gx, gz, line, last: Math.min(420, last + 16) };
  }
  // the place on the middle line at s, and the way it goes there
  function onCourse(C, s, o) {
    const L = C.line; let i = 0; while (i < L.length - 2 && L[i + 1].s < s) i++;
    const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 2)], p = L[i], q = L[Math.min(L.length - 1, i + 1)], k = q.s > p.s ? clamp((s - p.s) / (q.s - p.s), 0, 1) : 0, l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    o.x = p.x + (q.x - p.x) * k; o.z = p.z + (q.z - p.z) * k; o.dx = (b.x - a.x) / l; o.dz = (b.z - a.z) / l;
    if (s < L[0].s) { o.x -= o.dx * (L[0].s - s); o.z -= o.dz * (L[0].s - s); }
    return o;
  }

  // ---- THE SEA AT THE COAST, second by second ------------------------------------
  /* One wave: the rise that comes with the front, then the long rise behind it
     (a tsunami is not over when its front has passed, it has begun), the stand,
     the fall past the old level, and back. Metres over the sea's rest. */
  function buildArc(peak, draw, rel) {
    const S = [], add = (n, d, a, b, w) => S.push({ n, d, a, b, w });
    add("draw", 14 + Math.min(8, peak), 0, draw, 0);
    add("lull", 5, draw, draw, 0);
    let from = draw;
    rel.forEach((k, i) => {
      const p = peak * k, w = i + 1;
      add("approach", 1, from, from, w);                 // (as long as the front takes: runFront below)
      add("surge", 30 + p * 2.2, p * 0.58, p, w);
      add("hold", 12 + p * 0.8, p, p * 0.93, w);
      const last = i === rel.length - 1, to = last ? -Math.min(1.6, peak * 0.2) : -Math.min(2.2, peak * 0.3);
      add(last ? "drain" : "ebb", 16 + p * 1.4, p * 0.93, to, w);
      add("trough", last ? 16 : 5, to, last ? to * 0.4 : to, w);
      from = to;
    });
    add("calm", 24, from * 0.4, 0, rel.length);
    return S;
  }
  /* THE FRONT AT SEA. As fast as the water under it is deep (root of g times
     depth), twice the clock of the real one far out, its own at the shore. */
  const FAR = -850;
  function frontSpeed(s, H) {
    const d = s < 0 ? -s * 0.075 + 1.5 : 1.5;
    return Math.sqrt(9.81 * (d + H)) * (1 + 1.7 * smooth(-120, -600, s));
  }

  let ev = null, autoCD = CFG.TSUNAMI_PERIOD, panicCD = 0, noted = "";

  // why it did not start: a word, for whoever asked (CBZ.cityTsunamiWhy)
  function no(why) { CBZ.cityTsunamiWhy = why; if (typeof console !== "undefined") console.warn("[tsunami] not started: " + why); return false; }
  CBZ.cityTsunami = function (opts) {
    if (CFG.TSUNAMI === false) return no("switched-off");
    if (!CBZ.waterSurgeSet || !CBZ.tsuRunup) return no("no-water-module");
    if (ev) return no("already-running");
    if (!CBZ.waterField || !CBZ.waterField.shoreAt) return no("no-coast-yet");
    opts = opts || {};
    if (!opts.told && CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return no("the-host-says-when");
    CBZ.cityTsunamiWhy = "";
    const P = CBZ.player, px = opts.x != null ? opts.x : P && P.pos ? P.pos.x : 0, pz = opts.z != null ? opts.z : P && P.pos ? P.pos.z : 0;
    const L = landfall(px, pz);
    if (!L) return no(CBZ.cityWaterAt && nearCoast(px, pz, 900) ? "only-a-pond" : "no-water-within-900-m");
    const u = opts.mag != null ? clamp(+opts.mag, 0, 1) : roll(), over = (v, k, d) => (v != null ? +v : CFG[k] !== d ? +CFG[k] : null);
    const pk = over(opts.peak, "TSUNAMI_PEAK", 5.4), peak = pk != null ? pk : 0.6 + 11.4 * u * u;
    const dr = over(opts.draw, "TSUNAMI_DRAW", -2.6), draw = dr != null ? dr : -Math.min(5.2, 0.6 + peak * 0.42);
    const waves = opts.waves != null ? Math.max(1, opts.waves | 0) : peak < 3 ? 1 : 2;
    const r = waves > 1 ? roll() : 0, rel = opts.rel ? opts.rel : waves === 1 ? [1] : waves === 2 ? (r < 0.7 ? [0.62 + r * 0.2, 1] : [1, 0.6]) : [0.5, 1, 0.62];
    /* THE SQUARE OF LAND THAT IS A FLOW: some way out to sea, the rest inland. */
    const half = PHONE ? 230 : 320, n = PHONE ? 160 : 216, back = Math.min(half - 90, 70 + peak * 22);
    const cx = L.x + (L.river ? L.ax * 60 : L.dx * back), cz = L.z + (L.river ? L.az * 60 : L.dz * back);
    const F = CBZ.tsuRunup.create({ cx, cz, half, maxN: n, cell: 1, groundAt: bedAt, restY: restSea(), blocks: blocksNear(cx, cz, half), build: false });
    F.river = !!L.river;
    // what the front has gone over is brown: a river from bank to bank, a sea as far out as it is shallow
    F.brown = (x, z) => {
      if (!ev || ev.F !== F || !ev.wave || ev.stage === "trough" || ev.stage === "calm") return 0;
      if (ev.course) { const k = F.cellAt(x, z); return k >= 0 && ev.course.T[k] < ev.frontS - 3 ? 1 : 0; }
      const s = (x - ev.cx) * ev.dx + (z - ev.cz) * ev.dz;
      const l = (z - ev.cz) * ev.dx - (x - ev.cx) * ev.dz, w = 34 * Math.sin(l * 0.017 + 0.6) + 21 * Math.sin(l * 0.041 + 2.1) + 11 * Math.sin(l * 0.093);      // (its seaward edge is no ruled line)
      return s > ev.frontS - 3 ? 0 : ev.river ? 1 : smooth(-210, -70, s + w);
    };
    ev = {
      t: 0, segT: 0, seg: 0, px, pz, due: opts.at != null ? +opts.at : null, k: 1, peak, draw, mag: u, rel, segs: buildArc(peak, draw, rel), cx: L.x, cz: L.z, dx: L.dx, dz: L.dz, ax: L.ax, az: L.az, river: !!L.river, L,
      frontS: FAR, ahead: 0, level: 0, F, phase: "draw", wave: 0, field: false, wear: null, crashed: 0, debris: null, takeCd: 0, structCd: 0, under: 0, near: 1e9, flowK: 0,
    };
    noted = "";
    if (CBZ.cityEvent) { try { CBZ.cityEvent("tsunami", { x: ev.cx, z: ev.cz, peak, waves }, { silent: true, noWanted: true }); } catch (e) {} }
    return true;
  };

  // the front's own height over the water before it, by where it is
  const seg = () => ev.segs[ev.seg];
  function advance(dt) {
    ev.t += dt; ev.segT += dt;
    let g = seg();
    if (!g) return false;
    if (g.n === "approach") {
      // behind the front the sea is already up; the arc waits for it at the shore
      const H = Math.max(1, ev.peak * ev.rel[g.w - 1] * 0.58 - g.a);
      if (ev.wave !== g.w) { ev.wave = g.w; ev.frontS = g.w > 1 ? -420 : FAR; ev.crashed = 0; }
      ev.frontS += frontSpeed(ev.frontS, H) * dt;
      if (ev.frontS > (ev.course ? ev.course.last : ev.river ? 330 : -6)) { ev.seg++; ev.segT = 0; }
    } else {
      // (over the land the line only tells the sheet outside the field where the sea has got to)
      if (g.n === "surge") ev.frontS += Math.max(2, 8 * (1 - ev.segT / 60)) * dt;
      if (ev.segT >= g.d) { ev.seg++; ev.segT = 0; }
    }
    g = seg();
    if (!g) return false;
    const k = clamp(ev.segT / g.d, 0, 1);
    ev.phase = g.n === "approach" ? "surge" : g.n === "trough" ? "drain" : g.n; ev.stage = g.n;
    if (g.n === "approach") { const p = ev.peak * ev.rel[g.w - 1]; ev.level = p * 0.58; ev.ahead = ev.level - g.a; }
    else {
      const e = g.n === "draw" ? smooth(0, 1, Math.pow(k, 0.8)) : g.n === "surge" ? 1 - Math.pow(1 - k, 1.6) : g.n === "hold" ? k : smooth(0, 1, k);
      ev.level = g.a + (g.b - g.a) * e;
      // it comes in surges: nobody ever filmed one that rose like a bath
      if (g.n === "surge") ev.level += Math.min(0.5, 0.07 * ev.peak) * Math.sin(ev.segT * 0.62) * (1 - k) + Math.min(0.3, 0.04 * ev.peak) * Math.sin(ev.segT * 1.37 + 1.1) * (1 - k);
      // ahead of the line outside the field: the sea of before this wave, forgotten as the land fills
      if (g.n === "surge") { const was = ev.segs[ev.seg - 1].a; ev.ahead = Math.max(0, ev.level - was) * (1 - smooth(0.75, 1, k)); } else ev.ahead = 0;
    }
    return true;
  }

  // ---- THE SHEET WEARS THE FLOOD ---------------------------------------------------
  /* The city's sea has a plain program for every day. The one that can show a
     flow on the land is asked for while the sea is going out and put on when
     the driver has it; both share one block of uniforms, so the change is not
     to be seen. */
  function wear() {
    const sea = CBZ.citySea;
    if (!sea || !sea.isMesh || !CBZ.makeDisasterWaterMaterial || !CBZ.citySeaUniforms) return;
    let w = sea.userData.floodWear;
    if (!w) {
      const m = CBZ.makeDisasterWaterMaterial({ kind: "city", uniforms: CBZ.citySeaUniforms, name: "CBZ Ocean Water (ashore)" });
      if (CBZ.aerialHaze) CBZ.aerialHaze(m);
      const ask = new THREE.Mesh(sea.geometry, m); ask.frustumCulled = false;
      w = sea.userData.floodWear = { m, plain: sea.material, ask, t: null, asked: false };
    }
    if (ev) ev.wear = w;
    if (sea.material === w.m) return;
    if (!w.asked) { w.asked = true; w.t = CBZ.programTicket ? CBZ.programTicket(w.ask) : null; return; }
    if (CBZ.programLinked && !CBZ.programLinked(w.t, true)) return;
    w.plain = sea.material; sea.material = w.m;
  }
  function undress() {
    const sea = CBZ.citySea, w = sea && sea.userData && sea.userData.floodWear;
    if (!w) return;
    if (CBZ.waterDriveRunup) CBZ.waterDriveRunup(sea, { aheadDrop: 0, churn: 0, sediment: 0 });
    if (sea.material === w.m) sea.material = w.plain;
    w.asked = false;
  }

  // ---- THE FIELD ----------------------------------------------------------------
  // everything that asks for water in a street (a swimmer, a car, a corpse) asks here: city/waterfield.js
  const _q = {};
  const DOOR = {
    depthAt(x, z) { const F = CBZ.tsuRunup.current(); if (!F) return 0; const r = F.sample(x, z, _q); return r.in > 0.5 && r.forced < 0.5 && r.depth > 0.02 ? r.depth : 0; },
    flowAt(x, z, o) { const F = CBZ.tsuRunup.current(); o.x = o.z = o.speed = 0; if (!F) return o; const r = F.sample(x, z, _q); if (r.in > 0.5 && r.depth > 0.02) { o.x = r.u; o.z = r.v; o.speed = r.speed; } return o; },
  };
  function openField() {
    const F = ev.F;
    if (ev.field || !F.ready) return;
    ev.field = true;
    F.reset(); F._endT = null;
    ev.course = ev.river ? course(F, ev.L) : null; const C = ev.course;
    CBZ.tsuRunup.attach(F, {
      // the way out is long and nobody waits for it: twice the clock from the drain on
      get rate() { return (ev ? ev.k : 1) * (!ev || ev.stage === "drain" || ev.stage === "trough" || ev.stage === "calm" ? 2 : 1); },
      forcing: C ? (x, z) => { const k = F.cellAt(x, z), t = k < 0 ? 1e9 : C.T[k]; return CBZ.waterSeaY() - (ev && ev.F === F ? ev.ahead * (t > 1e8 ? 1 : smooth(ev.frontS - 9, ev.frontS + 2, t)) : 0); }
        : (x, z) => CBZ.waterSeaY() - (CBZ.waterFrontFormulaDrop ? CBZ.waterFrontFormulaDrop(x, z) : 0),
      live: () => !!(CBZ.game && CBZ.game.mode === "city"),
      until: (f) => { const e = CBZ.waterEventGet(); if (e && e.owner !== "city-tsunami") return true; return !e && f._endT != null && f.landVol < Math.max(4, f.peakLandVol * 0.002) && (f.t - f._endT > 560 || !CBZ.tsuSilt || !(CBZ.tsuSilt.max > 0.06)); },      // (and the sea clear again: its brown is this sheet's)
    });
    // the river itself runs, up with the bore and down again after (its squares are given their level, not solved)
    if (C) F.after.push(() => { const w = ev && ev.F === F ? ev : null, f = w ? w.flow : 0, front = w ? w.frontS : 1e9; for (let m = 0; m < C.ks.length; m++) { const k = C.ks[m], t = C.T[k], v = t > front ? 0 : f > 0 && front - t < 60 ? f + 2.5 : f; F.u[k] = C.gx[m] * v; F.v[k] = C.gz[m] * v; } });
    if (CBZ.groundWaterFieldSet) CBZ.groundWaterFieldSet(DOOR);
    if (CBZ.tsuWhite) CBZ.tsuWhite.attach(root());
  }
  function closeField() {
    if (CBZ.groundWaterField && CBZ.groundWaterField() === DOOR) CBZ.groundWaterFieldSet(null);
    if (CBZ.tsuWhite) { CBZ.tsuWhite.seaFront(null); if (CBZ.tsuWhite.detach) CBZ.tsuWhite.detach(); }
    undress();
  }

  /* ONE WAVE FOR A WHOLE ROOM (net/netcrowd.js): its size, the place it was called at and its clock are
     all there is to it. {.., rel, at: seconds it has been going}: another machine starts the same
     one; cityTsunamiAt(seconds) keeps the two clocks together, a little faster or slower, never a jump. */
  CBZ.cityTsunamiSeed = function () { return ev ? { x: ev.px, z: ev.pz, mag: ev.mag, peak: ev.peak, draw: ev.draw, waves: ev.rel.length, rel: ev.rel.slice(), at: Math.round(ev.t * 10) / 10 } : null; };
  CBZ.cityTsunamiAt = function (t) { if (ev) ev.due = +t; };
  function pace(dt) {
    ev.k = 1; if (ev.due == null) return dt;
    ev.due += dt; const out = () => ev.due - ev.t, still = () => { const g = seg(); return g && (g.n === "draw" || g.n === "lull"); };
    // (who comes in the middle of it has nothing to see of the sea going out)
    if (out() > 3 && ev.F.ready && !ev.wave) for (let i = 0; i < 900 && out() > 0.3 && still(); i++) if (!advance(0.1)) break;
    const l = out(); ev.k = l > 0.25 ? Math.min(5, 1 + l * 0.5) : l < -0.25 ? Math.max(0.4, 1 + l * 0.3) : 1;
    return dt * ev.k;
  }

  CBZ.cityTsunamiState = function () {
    if (!ev) return null;
    const g = seg();
    return {
      phase: ev.phase, stage: ev.stage, phaseU: g ? clamp(ev.segT / g.d, 0, 1) : 1, t: ev.t, level: ev.level, surge: CBZ.waterSurge ? CBZ.waterSurge() : 0,
      frontS: ev.frontS, peak: ev.peak, draw: ev.draw, mag: ev.mag, waves: ev.rel.length, waveN: ev.wave, rel: ev.rel.slice(),
      cx: ev.cx, cz: ev.cz, dx: ev.dx, dz: ev.dz, river: ev.river, crashed: !!ev.crashed, field: ev.field ? ev.F.stats() : null, worn: !!(ev.wear && CBZ.citySea.material === ev.wear.m),
      debris: ev.debris ? ev.debris.stats() : null, swept: SWEPT.length,
    };
  };
  let tail = null;                                   // the land's last water after the event
  function end(now) {
    if (!ev) return;
    const F = ev.F, field = ev.field, D = ev.debris;
    ev = null;
    CBZ.waterSurgeSet(0);
    if (CBZ.waterEventClear) CBZ.waterEventClear("city-tsunami");
    if (now || !field) { if (D) { D.strandAll(); D.dispose(); } CBZ.tsuRunup.detach(F); letGo(); closeField(); return; }
    F.settle = 0; F._endT = F.t; tail = { F, D, t: 0 };
  }
  CBZ.cityTsunamiStop = function () { end(true); if (tail) { if (tail.D) { tail.D.strandAll(); tail.D.dispose(); } CBZ.tsuRunup.detach(tail.F); tail = null; letGo(); closeField(); } if (CBZ.tsuSheet) CBZ.tsuSheet.wipe(); treesRest(true); };

  // ---- WHAT IT CARRIES -------------------------------------------------------------
  const cars = [];
  function field() {
    if (!ev || !ev.field || CFG.TSU_DEBRIS === false || !CBZ.tsuDebrisField) return null;
    if (ev.debris) return ev.debris;
    const F = ev.F, sea = (x, z) => CBZ.citySeaHeightAt(x, z), gnd = (x, z) => { const r = F.sample(x, z, _q); return r.in > 0 && isFinite(r.bed) ? r.bed : bedAt(x, z); };
    ev.debris = CBZ.tsuDebrisField({
      root: root(), seaY: sea, groundY: gnd, flowAt: CBZ.tsuRunup.debrisFlow(F, sea, gnd), blockedAt: (x, z) => !!F.blockAt(x, z), againstWall: (x, z) => !!(F.blockAt(x + 1.6, z) || F.blockAt(x - 1.6, z) || F.blockAt(x, z + 1.6) || F.blockAt(x, z - 1.6)),
      forEachActor(fn) {
        const P = CBZ.player;
        if (P && !P.dead && !P.driving && P.pos) fn({ pos: P.pos, isPlayer: true });
        for (const p of CBZ.cityPeds || []) if (p && !p.dead && p.pos) fn(p);
      },
      strike(a, i) {
        if (a.isPlayer) {
          if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(i.damage, a.pos.x - i.dirX * 3, a.pos.z - i.dirZ * 3, i.cause, false, null, false);
          if (CBZ.body && CBZ.body.hit && CBZ.city && CBZ.city.playerActor) try { CBZ.body.hit(CBZ.city.playerActor, { dir: { x: i.dirX, z: i.dirZ }, force: i.force, knockdown: 1 }); } catch (e) {}
          return;
        }
        if (a.hp != null) a.hp -= i.damage;
        if ((a.hp == null || a.hp <= 0) && CBZ.cityKillPed) try { CBZ.cityKillPed(a, { fromX: a.pos.x - i.dirX * 3, fromZ: a.pos.z - i.dirZ * 3, force: i.force, fling: 2, byPlayer: false }, i.cause); } catch (e) {}
      },
    });
    return ev.debris;
  }
  const NEAR = [];
  function entrain(dt) {
    ev.takeCd -= dt;
    if (ev.takeCd > 0) return;
    ev.takeCd = 0.12;
    const D = field(), F = ev.F;
    if (!D) return;
    let n = 0;
    const deep = (x, z, d) => { const r = F.sample(x, z, _q); return r.in > 0.5 && r.depth >= d ? r : null; }, draft = CBZ.tsuDebrisDraft || { car: 0.55 };
    for (const c of CBZ.cityCars || []) {
      if (n > 2) break;
      if (!c || c.player || c._tsuTaken || !c.group || !c.group.parent || !c.pos || (CBZ.isMarineHull && CBZ.isMarineHull(c))) continue;
      const r = deep(c.pos.x, c.pos.z, draft.car * (0.85 + 0.4 * ((c.pos.x * 7.13 + c.pos.z * 3.7) % 1 + 1) % 1));
      if (!r) continue;
      c._tsuTaken = 1; c.dead = true; c.abandoned = true; c.ai = false; c.v = c.vx = c.vz = 0;
      const it = D.takeWorld(c.group, "car");
      if (it) { it.vx = r.u * 0.3; it.vz = r.v * 0.3; it.car = c; cars.push(it); }
      n++;
    }
    const PB = CBZ.cityBeachPalms ? CBZ.cityBeachPalms() : null;
    if (PB && PB.list) for (let i = 0; i < PB.list.length && n < 3; i++) {
      const p = PB.list[i];
      // (a palm stands in two metres of it; what goes is what stands where it is deep and fast)
      if (!p || p._taken || p._tsuStay) continue;
      const r = deep(p.x, p.z, 1.6);
      if (!r || r.speed * r.speed * r.depth < 26) continue;
      if (roll() < 0.6) { p._tsuStay = true; continue; }
      const t = PB.take(i);
      if (t) { D.take(t.group, t.x, t.z, "log"); n++; }
    }
    const SP = CBZ.cityStreetShootables ? CBZ.cityStreetShootables() : null;
    if (SP) for (const s of SP) {
      if (n > 4) break;
      if (!s || s.over || s._tsuTaken || !s.group || !/^(bin|newsbox|cone)$/.test(s.type) || !deep(s.x, s.z, 0.35)) continue;
      s._tsuTaken = 1; s.over = true;
      if (CBZ.colliders) { const k = CBZ.colliders.findIndex((c) => c.ref === s.group); if (k >= 0) { CBZ.colliders.splice(k, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
      D.take(s.group, s.x, s.z, "panel"); n++;
    }
    // chairs, boards, crates, tubs, bikes: what is loose in the street, near by
    const c = CBZ.camera && CBZ.camera.position;
    if (c && CBZ.cityBreakablesNear && CBZ.cityPropFloatOff) { let m = 0; for (const b of CBZ.cityBreakablesNear(c.x, c.z, 130, NEAR)) { if (m > 2) break; if (b.smashed || !deep(b.x, b.z, 0.4)) continue; const g = CBZ.cityPropFloatOff(b); if (!g) continue; root().add(g); D.take(g, b.x, b.z, "panel"); m++; } }
  }
  /* THE LOAD IN ITS TOE. It has been over a harbour and a coast road before it
     is here: boards, pallets, roofs, boxes off the quay ride in the foot of the
     front and are let go along the shore, or up the river. */
  function load() {
    ev.loaded = ev.wave;
    if (ev.wave > 1 && ev.rel[0] >= 0.99 || ev.peak < 1.2) return;
    const k = clamp(ev.peak / 7, 0.3, 1) * (PHONE ? 0.45 : 1);
    ev.debris.churn({ nBoards: Math.round(130 * k), nPallets: Math.round(26 * k), nRoofs: Math.round(16 * k), nContainers: Math.round(7 * k), nCars: 0, halfW: ev.river ? 34 : 190 });
  }
  /* AND WHAT THE STREETS THEMSELVES GIVE: it comes up behind the front, thick, for
     as long as the water still gains ground, and goes on with it. */
  let feedT = 0; const FEED = [];
  function feed(dt) {
    const D = field(), F = ev.F, c = CBZ.camera && CBZ.camera.position; if (!D || !c || ev.peak < 1.2 || (feedT -= dt) > 0) return; feedT = 0.15;
    if (!ev.fed) { ev.fed = true; const k = clamp(ev.peak / 7, 0.3, 1) * (PHONE ? 0.35 : 1); D.churn({ hold: true, nTangles: Math.round(110 * k), nBoards: Math.round(90 * k), nPallets: Math.round(20 * k), nRoofs: Math.round(12 * k), nContainers: Math.round(3 * k), nCars: 0 }); return; }
    if ((ev.keepT = (ev.keepT || 0) - 0.15) <= 0) { ev.keepT = 1.5; D.keep(c.x, c.z, 210); }
    if (!D.held()) return;
    const n = F.n, t = F.t, A = F.arrive; let m = 0; FEED.length = 0;
    for (let k = (Math.random() * 3) | 0; k < n * n; k += 3) {
      const a = A[k] >= 0 ? t - A[k] : -1; if (a < 0.7 || a > 7 || F.h[k] < 0.55) continue;
      const d = Math.hypot(F.x0 + (k % n + 0.5) * F.cell - c.x, F.z0 + (((k / n) | 0) + 0.5) * F.cell - c.z); if (d < 9 || d > 165) continue;
      FEED.push(k); }
    // (the front past him, more comes down with the stream from where he does not look close)
    if (!FEED.length) for (let q = 0; q < 40; q++) { const a = Math.random() * 6.283, d = 70 + 90 * Math.random(), k = F.cellAt(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d); if (k >= 0 && !F.forced[k] && F.h[k] > 0.8 && Math.hypot(F.u[k], F.v[k]) > 1.2 && F.bid[k] < 0 && F.u[k] * Math.cos(a) + F.v[k] * Math.sin(a) < 0) FEED.push(k); }
    const w = PHONE ? 1 : 4; while (m++ < w && FEED.length) { const k = FEED[(Math.random() * FEED.length) | 0]; if (F.bid[k] >= 0) continue; if (!D.surface(F.x0 + (k % n + Math.random()) * F.cell, F.z0 + (((k / n) | 0) + Math.random()) * F.cell, F.u[k], F.v[k])) break; }
  }
  // the panes of a shop give way when it stands a metre against them, and it goes in
  let paneT = 0;
  function panes(dt) {
    if (!CBZ.cityShatterBox || (paneT -= dt) > 0) return; paneT = 0.35; const c = CBZ.camera.position; let best = null, bd = 170;
    for (const b of ev.F.blocks) { if (b.fallen || !(b.hNow > 1) || !(b.hv2Now > 1.5) || b.hNow < (b._pane || 0) + 0.9) continue; const d = Math.hypot(b.x - c.x, b.z - c.z) - Math.max(b.w, b.d) * 0.5; if (d < bd) { bd = d; best = b; } }
    if (!best) return; const y = best.rimNow - best.hNow, lo = best._pane || 0; best._pane = best.hNow;
    try { CBZ.cityShatterBox(best.x, best.z, best.yaw || 0, best.w * 0.5 + 0.8, best.d * 0.5 + 0.8, y + lo, y + best.hNow - 0.25, { power: 0.5, dir: { x: ev.dx, z: ev.dz } }); } catch (e) {}
  }
  // who sits at a wheel puts his foot down, or leaves the car and runs; one or two lean on the horn
  let shockT = 0;
  function drivers(dt) {
    if (!CBZ.carDriverShock || (shockT -= dt) > 0) return; shockT = 0.4; const F = ev.F;
    let n = 0; for (const c of CBZ.cityCars || []) {
      if (n > 1) break; if (!c || !c.ai || c.dead || c.player || c._tsuTaken || c._tsuShock || !c.pos) continue; let near = false;
      for (let k = 0; k < 8 && !near; k++) { const a = k * 0.785, r = F.sample(c.pos.x + Math.sin(a) * 45, c.pos.z + Math.cos(a) * 45, _q); near = r.in > 0.5 && r.forced < 0.5 && r.depth > 0.15; if (near) near = { x: c.pos.x + Math.sin(a) * 45, z: c.pos.z + Math.cos(a) * 45 }; }
      if (!near) continue; c._tsuShock = 1; n++; CBZ.carDriverShock(c, null, near, true); if (CBZ.carHornLean && (ev.horns = (ev.horns || 0) + 1) <= 3) CBZ.carHornLean(c, null);
    }
  }
  const _toe = {};
  function toe() {
    const s = ev.frontS, f = _toe; if (ev.course) onCourse(ev.course, s - 9, f); else { f.x = ev.cx + ev.dx * s; f.z = ev.cz + ev.dz * s; f.dx = ev.dx; f.dz = ev.dz; } f.H = Math.max(2, ev.ahead); f.seaY = CBZ.waterSeaY() - ev.ahead * 0.55; f.turbid = 0.8; f.t = ev.t; f.v = 7;
    f.narrow = ev.river;
    f.land = ev.river ? clamp((s + 260) / 520, 0, 1) : clamp((s + 30) / 50, 0, 1);
    return f;
  }
  /* BOATS LEAVE THEIR MOORINGS when the river stands a metre over the quay or
     runs: small craft only (a ship of twenty metres stays on its chains and
     rises). They go where the water goes, also up the street. */
  function loosen() {
    const D = field(); if (!D) return; let n = 0;
    for (const c of CBZ.cityCars || []) {
      if (n > 1) break;
      if (!c || c.player || c._tsuTaken || !c.group || !c.group.parent || !c.pos || !(CBZ.isMarineHull && CBZ.isMarineHull(c)) || (c.npcDriver && !c.npcDriver.dead) || c._yacht) continue;
      const spec = c._hullSpec, loa = spec && spec.loa || 7; if (loa > 14) continue;
      const r = ev.F.sample(c.pos.x, c.pos.z, _q); if (!(r.in > 0.5) || r.bed + r.depth < restSea() + 1.1 || r.speed < 1.5 && ev.level < 2) continue;
      c._tsuTaken = 1; c.abandoned = true; c.ai = false; c.v = c.vx = c.vz = 0;
      const it = D.takeWorld(c.group, "boat"); if (it) { it.floated = true; it.vx = r.u * 0.4; it.vz = r.v * 0.4; it.car = c; cars.push(it); n++; }
    }
  }
  /* TREES. Palms bend with the stream and swing in it, and stand up again but
     for a little; what stands in two fast metres and more goes over, some of it.
     (Which ones is the square's own number, so it is the same every time.) */
  const LEAN = new Map(), asked = new Set();
  function trees(dt) {
    const F = CBZ.tsuRunup.current(), PB = CBZ.cityBeachPalms ? CBZ.cityBeachPalms() : null, c = CBZ.camera && CBZ.camera.position;
    if (PB && PB.bend && PB.list) for (let i = 0; i < PB.list.length; i++) {
      const p = PB.list[i]; if (!p || p._taken) { LEAN.delete(i); continue; }
      const r = F ? F.sample(p.x, p.z, _q) : null, wet = r && r.in > 0.5 && r.depth > 0.25; let L = LEAN.get(i);
      if (!L) { if (!wet) continue; LEAN.set(i, L = { a: 0, x: r.u, z: r.v, set: 0, ph: i * 1.7 }); }
      const push = wet ? Math.min(0.62, 0.0052 * r.speed * r.speed * Math.min(r.depth, p.h || 6) * 1.6) : 0, k = Math.min(1, dt * (push > L.a ? 1.6 : 0.8));
      if (wet && r.speed > 0.6) { L.x += (r.u - L.x) * k; L.z += (r.v - L.z) * k; }
      L.set = Math.max(L.set, push * 0.22); L.a += (Math.max(push, L.set) - L.a) * k;
      const t = (CBZ.now || 0) * 0.001; PB.bend(i, L.x, L.z, L.a + (wet ? 0.05 * Math.min(1, r.speed / 4) * (Math.sin(t * 2.3 + L.ph) + 0.6 * Math.sin(t * 3.9 + L.ph * 2)) : 0));
    }
    if (!F || !c || !CBZ.treesStruck || (trees.t = (trees.t || 0) - dt) > 0) return;
    trees.t = 0.25;
    for (let m = 0, n = 0; m < 60 && n < 5; m++) {
      const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * 150, k = F.cellAt(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d);
      if (k < 0 || asked.has(k) || F.forced[k] || F.h[k] < 1.7) continue;
      const u = F.u[k], v = F.v[k], sp = Math.hypot(u, v); if (F.h[k] * sp * sp < 19) continue;
      asked.add(k); n++; if ((Math.imul(k, 2654435761) >>> 0) / 4294967296 > 0.65) continue;
      try { CBZ.treesStruck({ x: F.x0 + (k % F.n + 0.5) * F.cell, z: F.z0 + (((k / F.n) | 0) + 0.5) * F.cell, r: F.cell * 0.8, low: F.zb[k], top: F.zb[k] + F.h[k], dx: u / sp, dz: v / sp, v: sp * 2, most: 1 }); } catch (e) {}
    }
  }
  function treesRest(back) { asked.clear(); if (!back) return; const PB = CBZ.cityBeachPalms ? CBZ.cityBeachPalms() : null; if (PB && PB.bend) LEAN.forEach((L, i) => PB.bend(i, L.x, L.z, 0)); LEAN.clear(); }

  // a car is where it is drawn: whoever asks for it (a shot, a hand on its door) asks its record
  function carsFollow() {
    for (let i = cars.length - 1; i >= 0; i--) { const it = cars[i], c = it.car; if (!c || !it.obj || !it.obj.parent) { cars.splice(i, 1); continue; } c.pos.x = it.x; c.pos.z = it.z; c.heading = it.yaw; }
  }
  /* WOOD GOES, CONCRETE STANDS. Two storeys and light, in two metres and more
     of water that moves: lost. Everything else keeps its frame. */
  function sweepHouses(dt) {
    ev.structCd -= dt;
    if (ev.structCd > 0 || !CBZ.structure || !CBZ.structure.hit) return;
    ev.structCd = 0.9;
    for (const B of ev.F.blocks) {
      const lot = B.ref, b = lot && (CBZ.structure.boxOf ? CBZ.structure.boxOf(lot) : lot.building);
      if (!b || B.fallen || lot.demolished || lot._tsuSwept) continue;
      const st = b.storeys != null ? b.storeys : Math.max(1, Math.round((b.h || 6) / 3.2));
      if (st > 2 || !(B.hNow > 2) || !(B.hv2Now > 14)) continue;
      lot._tsuSwept = 1;
      try { CBZ.structure.hit(b.ox, Math.min((b.h || 6) * 0.5, 4), b.oz, 9.5 * B.hNow, { kind: "kinetic", sudden: true, lot, dirx: ev.dx, dirz: ev.dz }); } catch (e) {}
      if (lot.demolished) ev.F.setFallen(lot);
      return;
    }
  }

  // ---- WHO IS IN IT ------------------------------------------------------------------
  /* Knee deep and running it takes a grown man off his feet; waist deep it takes
     him along, head up, arms going; what he meets on the way, or half a minute
     of it, is what kills. */
  const SWEPT = [];
  function takePeople() {
    const F = ev.F;
    for (const p of CBZ.cityPeds || []) {
      if (!p || p.dead || p._swept || !p.pos || p.inCar || p.culled || p._parked || p.controlled) continue;
      const r = F.sample(p.pos.x, p.pos.z, _q);
      if (!(r.in > 0.5) || r.depth < 0.45 || p.pos.y > r.bed + r.depth) continue;
      if (r.depth < 1.15 && r.depth * r.speed * r.speed < 1.1) continue;
      p._swept = { t: 0, anim: CBZ.makeSwimAnim ? CBZ.makeSwimAnim() : null, was: p.controlled, yaw: Math.atan2(r.u, r.v), air: 22 + 26 * roll(), vx: r.u, vz: r.v };
      if (p._swept.anim) { p._swept.anim.prone = true; p._swept.anim.thrash = 0.9; }
      p.controlled = true; SWEPT.push(p);
      if (CBZ.citySay && roll() < 0.18) try { CBZ.citySay(p, "Help!", null, { secs: 1.6 }); } catch (e) {}
    }
  }
  function carryPeople(dt) {
    const F = CBZ.tsuRunup.current();
    for (let i = SWEPT.length - 1; i >= 0; i--) {
      const p = SWEPT[i], s = p._swept, r = F ? F.sample(p.pos.x, p.pos.z, _q) : null, d = r && r.in > 0.5 ? r.depth : 0;
      if (p.dead || !s || d < 0.4) { drop(p); SWEPT.splice(i, 1); continue; }
      s.t += dt;
      const k = Math.min(1, dt * 1.8); s.vx += (r.u * 0.92 - s.vx) * k; s.vz += (r.v * 0.92 - s.vz) * k;
      let nx = p.pos.x + s.vx * dt, nz = p.pos.z + s.vz * dt;
      if (F.blockAt(nx, p.pos.z)) { nx = p.pos.x; s.vx *= -0.2; } if (F.blockAt(nx, nz)) { nz = p.pos.z; s.vz *= -0.2; }
      const y = r.bed + Math.max(0, d - 1.42) + 0.05 * Math.sin(s.t * 3.1);
      p.pos.x = nx; p.pos.z = nz; p.pos.y = y; p.speed = 0; p.state = "idle";
      const g = p.group;
      if (g) { g.position.set(nx, y, nz); if (Math.hypot(s.vx, s.vz) > 0.8) { let a = Math.atan2(s.vx, s.vz) - s.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); s.yaw += a * Math.min(1, dt * 0.8); } g.rotation.y = s.yaw; }
      if (s.anim && CBZ.poseSwimmer && p.char && d > 1.1) { CBZ.swimAnimStep(s.anim, 0, dt); s.anim.floatD = Math.min(1.42, d); try { CBZ.poseSwimmer(p.char, s.anim, { vy: 0 }); } catch (e) {} }
      if (d > 1.3 && (s.air -= dt) <= 0 && CBZ.cityKillPed) { drop(p); SWEPT.splice(i, 1); try { CBZ.cityKillPed(p, { force: 0, byPlayer: false }, "drowned in the tsunami"); } catch (e) {} }
    }
  }
  function drop(p) { const s = p._swept; p._swept = null; if (s) p.controlled = !!s.was; if (p.group) { p.group.rotation.x = 0; p.group.rotation.z = 0; } if (!p.dead) { p.state = "flee"; p.fear = Math.max(p.fear || 0, 6); } }
  function letGo() { while (SWEPT.length) drop(SWEPT.pop()); for (const p of LOOK) lookAway(p); LOOK.length = 0; treesRest(); }

  /* FIRST THEY LOOK. Whoever stands by the shore when the sea has gone out stops
     and turns to it; some never see it, one after the other they understand, and
     run: away from the water, inland. Who has a ladder at hand goes up it. */
  const LOOK = []; let runT = 0;
  const free = (p) => p && !p.dead && p.pos && !p._swept && !p.inCar && !p.culled && !p._parked && !p.vendor && !(p.ko > 0) && !p._climb;
  function lookAway(p) { const L = p._tsuLook; p._tsuLook = null; if (L && p.controlled === L) p.controlled = L.was; }
  function look(dt) {
    const st = ev.stage, W = CBZ.waterField;
    if (st === "draw" && ev.t > 5 || st === "lull") {
      if ((runT -= dt) <= 0) {
        runT = 0.7; const P = CBZ.player.pos; let n = 0;
        for (const p of CBZ.cityPeds || []) {
          if (n > 1 || LOOK.length > 22) break;
          if (!free(p) || p.controlled || p._tsuLook || p.state === "flee" || p.rage || p.companion || Math.hypot(p.pos.x - P.x, p.pos.z - P.z) > 110) continue;
          const s = W.shoreAt(p.pos.x, p.pos.z); if (s < 1 || s > 45) continue;
          const u = roll(); if (u > 0.6) continue;
          // which way the water lies from him
          const h = 8, gx = W.shoreAt(p.pos.x + h, p.pos.z) - W.shoreAt(p.pos.x - h, p.pos.z), gz = W.shoreAt(p.pos.x, p.pos.z + h) - W.shoreAt(p.pos.x, p.pos.z - h);
          const L = { was: p.controlled, yaw: Math.atan2(-gx, -gz), go: -520 + 420 * roll() }; p._tsuLook = L; p.controlled = L; p.speed = 0; p.state = "idle"; LOOK.push(p); n++;
        }
      }
    }
    for (let i = LOOK.length - 1; i >= 0; i--) {
      const p = LOOK[i], L = p._tsuLook, hurt = !L || p.dead || p._swept || p.controlled !== L || (p.fear || 0) > 6 || p.rage || p.ko > 0;
      if (hurt || st !== "draw" && st !== "lull" && ev.frontS > L.go || !p.group) { lookAway(p); LOOK.splice(i, 1); if (p.dead || p._swept) continue; run(p); continue; }
      let a = L.yaw - p.group.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a)); p.group.rotation.y += a * Math.min(1, dt * 2.4); p.speed = 0;
    }
  }
  function run(p) {
    p.fear = Math.max(p.fear || 0, 8); p.alarmed = Math.max(p.alarmed || 0, 6);
    const C = CBZ.climb;
    if (C && C.list) for (const L of C.list) {
      if (L.climber || L.over || !(L.y1 - L.y0 > 3.2) || L.y1 < 4) continue;
      const b = L.bottom || { x: L.x + (L.nx || 0) * 0.75, z: L.z + (L.nz || 0) * 0.75 }, d = Math.hypot(p.pos.x - b.x, p.pos.z - b.z);
      if (d > 26 || Math.abs(p.pos.y - L.y0) > 1.5) continue;
      if (d < 1.4) { p.path = null; p.finalGoal = null; C.start(p, L, "up", { speedUp: 1.5 }); return; }
      p.state = "flee"; p._fleeTill = (CBZ.now || 0) + 6000; p.path = []; p.finalGoal = { x: b.x, z: b.z }; p.target && p.target.set(b.x, 0, b.z); return;
    }
    if (CBZ.cityFleeFrom && p.target) CBZ.cityFleeFrom(p, p.pos.x - ev.ax * 40, p.pos.z - ev.az * 40);
  }
  // the ones the water is close to, a few at a time, again and again
  let runI = 0;
  function runners() {
    const A = CBZ.cityPeds || [], F = ev.F; if (!A.length) return;
    for (let m = 0, n = 0; m < 90 && n < 6; m++) {
      const p = A[runI++ % A.length]; if (!free(p) || p.controlled || p.child && p.guardian || (p._tsuRun || 0) > ev.t) continue;
      let near = false; for (let k = 0; k < 8 && !near; k++) { const a = k * 0.785, r = F.sample(p.pos.x + Math.sin(a) * 42, p.pos.z + Math.cos(a) * 42, _q); near = r.in > 0.5 && r.forced < 0.5 && r.depth > 0.1; }
      // (upstairs, or in a house, he is better off where he is)
      if (!near || p.pos.y > _q.bed + 2.5 || CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(p.pos.x, p.pos.z)) continue; p._tsuRun = ev.t + 2.5; run(p); n++;
    }
  }

  function sweepPlayer(dt) {
    const P = CBZ.player, F = CBZ.tsuRunup.current();
    if (!P || P.dead || P.driving || !F) return;
    const r = F.sample(P.pos.x, P.pos.z, _q);
    if (!(r.in > 0.5) || r.depth < 0.3 || P.pos.y > r.bed + r.depth) return;
    // up to the chest he is shoved; from there on he swims in it and city/swim.js has the current
    const sw = CBZ.citySwimming && CBZ.citySwimming(), k = Math.min(1, r.depth / 1.1) * (sw ? 0.35 : 0.85);
    P.pos.x += r.u * k * dt; P.pos.z += r.v * k * dt;
    if (!sw && r.depth * r.speed * r.speed > 2.2 && P.stun != null) P.stun = Math.max(P.stun, 0.2);
    if (r.u * ev_dx() + r.v * ev_dz() < -0.5) under += dt;
  }
  const ev_dx = () => (ev ? ev.dx : 0), ev_dz = () => (ev ? ev.dz : 0); let under = 0;

  function nearCoast(x, z, r) {
    if (!CBZ.cityWaterAt) return false;
    for (let a = 0; a < 6.28; a += 0.52) for (let d = 0; d <= r; d += Math.max(8, r / 8)) if (CBZ.cityWaterAt(x + Math.sin(a) * d, z + Math.cos(a) * d)) return true;
    return false;
  }

  // ---- EVERY FRAME ---------------------------------------------------------------------
  CBZ.onUpdate(9.2, function (dt) {
    if (!on()) return;
    const g = CBZ.game, P = CBZ.player;
    if (!g || g.mode !== "city") { if (ev || tail) CBZ.cityTsunamiStop(); return; }
    if (tail) {
      // the land drains by itself; the ground takes the last of it
      tail.t += dt; if (tail.t > 20) tail.F.settle = 70; tail.F.seep = Math.min(0.05, 0.0012 * tail.t);
      trees(dt); if (tail.D) tail.D.step(dt, { dx: 0, dz: 1, flow: 0, sediment: 0.6 });
      if (CBZ.tsuRunup.current() !== tail.F) { if (tail.D) tail.D.strandAll(); tail = null; letGo(); closeField(); }
    }
    if (!ev) {
      if (!CFG.TSUNAMI_AUTO || CBZ.net && CBZ.net.noSim && CBZ.net.noSim() || g.state !== "playing" || !P || tail) return;
      if ((autoCD -= dt) > 0) return;
      autoCD = CFG.TSUNAMI_PERIOD;
      if (nearCoast(P.pos.x, P.pos.z, 260)) CBZ.cityTsunami();
      return;
    }
    if (tail) { if (tail.D) tail.D.strandAll(); tail = null; }
    const F = ev.F;
    // its bed is laid while the sea goes out, a few rows a picture
    if (!F.ready) { const t0 = performance.now(); do F.bedSlice(1); while (!F.ready && performance.now() - t0 < (PHONE ? 2 : 3)); } else openField();
    if (ev.t > 1.2) wear();
    if (!advance(pace(dt))) { end(false); return; }
    CBZ.waterSurgeSet(ev.level);
    const st = ev.stage, up = st === "surge" || st === "hold" || st === "approach", out = st === "drain" || st === "ebb" || st === "draw" || st === "trough";
    ev.flow = st === "approach" ? 5 : st === "surge" ? 4.2 : st === "hold" ? 0.8 : st === "drain" || st === "ebb" ? -5.5 : st === "draw" ? -1.4 : st === "trough" ? -2.5 : 0;
    ev.sed = st === "approach" ? 0.9 * smooth(-260, -20, ev.frontS) : st === "surge" ? 0.95 : up || out && ev.wave ? 0.8 : 0;
    CBZ.waterEventSet({
      owner: "city-tsunami", kind: "tsunami", phase: st === "approach" ? "sweep" : up ? "flooded" : out && ev.wave ? "drain" : "warn",
      cx: ev.cx, cz: ev.cz, dx: ev.dx, dz: ev.dz, frontS: ev.course ? -4000 : ev.frontS, frontWet: -2, frontWidth: 24, aheadDrop: ev.ahead,
      level: CBZ.waterSeaY(), waveAmp: 1, chopAmp: 1 + 0.6 * ev.sed, flow: ev.flow, sediment: ev.sed,
    });
    if (CBZ.tsuWhite && ev.field && ev.course) { const f = toe(), s = ev.frontS; CBZ.tsuWhite.seaFront(st === "approach" ? { cx: f.x, cz: f.z, dx: f.dx, dz: f.dz, s: 0, half: 30 } : null); void s; }
    else if (CBZ.tsuWhite && ev.field) CBZ.tsuWhite.seaFront(st === "approach" && ev.frontS > -520 ? { cx: ev.cx, cz: ev.cz, dx: ev.dx, dz: ev.dz, s: ev.frontS, half: 380, v: frontSpeed(ev.frontS, 4) } : null);
    if (ev.field && F.landVol > 20) { entrain(dt); loosen(); sweepHouses(dt); if ((ev.pplT = (ev.pplT || 0) + dt) > 0.2) { ev.pplT = 0; takePeople(); } }
    if (ev.field && st === "approach" && ev.frontS > -420 && ev.loaded !== ev.wave && field()) load();
    look(dt); if (ev.field && F.landVol > 20) { runners(); feed(dt); panes(dt); drivers(dt); } trees(dt);
    if (ev.debris) ev.debris.step(dt, { front: st === "approach" || st === "surge" && ev.segT < 5 ? toe() : null, dx: ev.dx, dz: ev.dz, flow: ev.flow, sediment: ev.sed });
    carsFollow();

    if (!P || !P.pos) return;
    // how far from him it is: heard long before, felt when it is near
    let near = 1e9;
    if (st === "approach" && ev.course) near = Math.min(Math.abs(ev.frontS), ev.field ? nearestWater(F, P.pos.x, P.pos.z) : 1e9);
    else if (st === "approach") near = Math.abs((P.pos.x - ev.cx) * ev.dx + (P.pos.z - ev.cz) * ev.dz - ev.frontS);
    else if (ev.field) near = nearestWater(F, P.pos.x, P.pos.z);
    ev.near = near;
    const big = clamp(ev.peak / 6, 0.25, 1.3), loud = st === "draw" || st === "lull" || st === "calm" ? 0 : st === "hold" ? 0.25 : 1;
    CBZ.waterRoar = loud * big * clamp(1 - near / 420, 0, 1) * 0.85; CBZ.waterGrind = loud * big * clamp(1 - near / 110, 0, 1) * smooth(5, 60, F.landVol * 0.02);
    if (CBZ.shake && near < 60 && loud === 1) CBZ.shake(0.16 * big * (1 - near / 60));
    if (st !== noted) {
      noted = st;
      const note = CBZ.city && CBZ.city.note;
      if (note && st === "draw") note("The water is going out. Fast.", 3.4);
      if (note && st === "approach" && ev.wave === 1) note("It's coming back.", 2.6);
    }
    // everybody runs from the water, inland; first they stand and look
    panicCD -= dt;
    if (panicCD <= 0 && (st === "approach" && ev.frontS > -300 || st === "surge")) {
      panicCD = 0.5;
      const s = Math.max(ev.frontS, -40);
      if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "explosion", pos: { x: P.pos.x - ev.ax * 40, y: 0, z: P.pos.z - ev.az * 40 }, radius: 190, intensity: 1.2 }); void s;
    }
    if (CBZ.predatorDread && loud) CBZ.predatorDread({ id: "tsunami" }, st === "hold" ? 0.5 : clamp(1.1 - near / 300, 0, 1), { dist: near });
  });
  // the nearest wet ground, looked for on eight bearings
  function nearestWater(F, x, z) {
    for (let r = 0; r < 260; r += r < 40 ? 6 : 20) for (let k = 0; k < 8; k++) { const a = k * 0.785, q = F.sample(x + Math.sin(a) * r, z + Math.cos(a) * r, _q); if (q.in > 0.5 && q.forced < 0.5 && q.depth > 0.1) return r; if (!r) break; }
    return 260;
  }
  // after he has moved (10), or his step would undo the shove
  CBZ.onUpdate(10.6, function (dt) {
    const g = CBZ.game;
    if (!(ev && ev.field || tail) || !g || g.mode !== "city" || g.state !== "playing") return;
    sweepPlayer(dt);
  });
  // after the people's own brains and poses
  CBZ.onUpdate(46.2, function (dt) { if (SWEPT.length) carryPeople(dt); });
  // after the sheet's own driver (city/world.js, 93)
  if (CBZ.onAlways) CBZ.onAlways(93.2, function () {
    const sea = CBZ.citySea, w = sea && sea.userData && sea.userData.floodWear;
    if (!w || sea.material !== w.m || !CBZ.waterDriveRunup) return;
    if (ev) CBZ.waterDriveRunup(sea, { frontC: [ev.cx, ev.cz], frontDir: [ev.dx, ev.dz], frontS: ev.course ? -4000 : ev.frontS, aheadDrop: ev.ahead, flowDir: ev.flow < 0 ? [-ev.dx, -ev.dz] : [ev.dx, ev.dz], flowSpeed: Math.abs(ev.flow || 0), sediment: ev.sed, churn: ev.stage === "approach" || ev.stage === "surge" ? 1 : 0.35, stand: ev.stage === "hold" ? 1 : 0, frontRun: 90 });
    else CBZ.waterDriveRunup(sea, { aheadDrop: 0, churn: 0, flowSpeed: 0.6 });
    if (!ev && !tail) { CBZ.waterRoar = CBZ.waterGrind = 0; }
  });

  CBZ.tsunamiAudit = function () {
    const s = CBZ.cityTsunamiState();
    return { running: !!ev, draining: !!tail, phase: s && s.phase, surge: CBZ.waterSurge ? CBZ.waterSurge() : 0, peakM: s && +s.peak.toFixed(2), waves: s && s.waves, waveN: s && s.waveN, frontS: s && +s.frontS.toFixed(1), field: s && s.field, worn: s && s.worn, swept: SWEPT.length, debris: s && s.debris, undertowSecs: +under.toFixed(1) };
  };
})();
