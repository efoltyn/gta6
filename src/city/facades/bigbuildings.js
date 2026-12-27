/* ============================================================
   city/facades/bigbuildings.js: THE LARGE LOW BUILDINGS A CITY RUNS ON.

     warehouse    a steel shed: cladding between portal frames on a concrete upstand, roller doors with their guides, hood
                  and posts, a glazed office end, gutter and downpipes, the firm's name on the fascia
     brickworks   a works of 1900: brick piers, blue-brick plinth, sill courses, a corbelled eaves, wall plates
     retail       a shop row, a store, a mall: brick piers between the shops, a lit box over each, a raised entrance
     hospital     ward windows with sun fins over a glazed lobby, a hung canopy over the way in, an ambulance bay
    transit      a bus station: glass between brick piers, numbered stands under one long canopy, a clock over the doors
    civichall    a school, a church, a bank, a ministry: an order of pilasters in stone, piers in brick, buttresses on a
                  church; a real porch, courses, cornice

   The same grammar dresses the building one walks into (city/buildings.js) and the relief of a metro's streets
   (city/metro_fabric.js FACADE CELLS, which hands ctx.grid: its painted bays, that the piers must stand between).
   dress: { style, use: "school" | "church" | "bank" | ..., big: the store's raised entrance }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const STEEL = 0x3c4248, SLAT = 0x9aa0a4, KERB = 0x8f8b84, GLASS = 0x2b3640, POST = 0xd9a522;
  // (noon is worth about two on a real wall; the fabric's shader decodes its colours itself)
  const tone = function (ctx, F, hex) { return ctx.grid ? hex : F.shade(hex, 0.62); };
  // (the street door stands in the middle bay of its face, so that face has an odd number of them)
  const bayNo = function (ctx, f, per) {
    if (ctx.grid && ctx.grid[f.s] > 0) return ctx.grid[f.s];
    const q = f.span / per, n = Math.max(1, Math.round(q));
    return f.s !== ctx.doorSide || n & 1 ? n : q > n ? n + 1 : n - 1;
  };
  // the middle of bay i counted from the left hand of somebody who looks at the wall
  const bayAt = function (f, n, i) { const t = -f.span / 2 + (i + 0.5) * f.span / n; return f.s === 1 || f.s === 2 ? t : -t; };

  // what is left of [-half, half] when the cuts are out of it
  function runs(half, cuts) {
    const out = []; let a = -half;
    for (const c of cuts.slice().sort((p, q) => p[0] - q[0])) { if (c[0] - a > 0.12) out.push([a, c[0]]); a = Math.max(a, c[1]); }
    if (half - a > 0.12) out.push([a, half]);
    return out;
  }
  /* A roller door that is shut: guides, the coiled sheet's hood, slats, two posts a lorry leans on. */
  function roller(ctx, F, f, t, W, H, sheet) {
    const st = tone(ctx, F, STEEL), sl = tone(ctx, F, sheet || SLAT);
    F.box(ctx, f, t, H / 2, W, H, 0.09, sl);
    if (!ctx.lite) for (let y = 0.35; y < H - 0.1; y += 0.35) F.box(ctx, f, t, y, W - 0.02, 0.05, 0.105, F.shade(sl, 0.78));
    F.box(ctx, f, t, 0.07, W, 0.14, 0.13, st);
    for (const s of [-1, 1]) F.rib(ctx, f, t + s * (W / 2 + 0.1), 0, H + 0.1, 0.2, 0.2, st);
    F.box(ctx, f, t, H + 0.26, W + 0.44, 0.46, 0.42, st);
    for (const s of [-1, 1]) {
      const p = t + s * (W / 2 + 0.5);
      if (ctx.fix) F.fix(ctx, "bollard", f, p, 0, 0.5, { out: 0.62 });
      else { F.box(ctx, f, p, 0.52, 0.18, 1.04, 0.18, POST, 0.5); }
    }
    F.shut(ctx, f, t - W / 2 - 0.3, t + W / 2 + 0.3, H + 0.5);
  }
  function downpipe(ctx, F, f, t, top, n, col) {
    if (ctx.fix) { F.fix(ctx, "pipe", f, t, 0, n + 0.01, { y1: top, tint: col, out: 0.35 }); return; }
    F.rib(ctx, f, t, 0.1, top - 0.3, 0.13, 0.15, col, n);
    F.box(ctx, f, t, top - 0.15, 0.3, 0.32, 0.26, col, n);
  }
  // the panel the name stands on, and what colour that is
  function named(ctx, F, f, y, h, w, n, on) { F.signPanel(ctx, f, y, h, w, n); ctx.__sign.on = on; }
  // framed glass: a pane the host cuts a window for, its sill and head, posts every `per`
  function glazing(ctx, F, f, t, y0, y1, W, col, per, GL) {
    F.box(ctx, f, t, (y0 + y1) / 2, W, y1 - y0, 0.03, GL);
    for (const [y, h, p] of [[y0 - 0.05, 0.1, 0.16], [y1 + 0.04, 0.08, 0.12]]) F.box(ctx, f, t, y, W + 0.16, h, p, col);
    const n = Math.max(1, Math.round(W / per));
    for (let i = 0; i <= n; i += ctx.lite ? n : 1) F.rib(ctx, f, t - W / 2 + i * W / n, y0, y1, 0.08, 0.1, col);
  }
  /* THE WALL OF A REAL SHELL is laid round its openings: what it leaves clear is what the host cuts and glazes. The street
     door is left out with them. (On a metro's painted wall this does nothing: F.cladAround.) */
  function skin(ctx, F, f, holes, col, kind) {
    const hs = f.s === ctx.doorSide ? holes.concat([{ t0: -1.05, t1: 1.05, y0: 0, y1: Math.min(2.6, ctx.FH - 0.4) }]) : holes;
    F.cladAround(ctx, f, 0, ctx.rTop, hs, 0.04, F.faced(ctx, F.shade(col, 0.99), kind));
  }
  function coping(ctx, F, top, out, col) { for (const f of F.faces(ctx)) F.box(ctx, f, 0, top + 0.05, f.span + 2 * out, 0.12, out + 0.3, col, -0.3); }

  // ------------------------------------------------------------------ the shed
  const LIVERY = [0x24507a, 0x9c3a2a, 0x2c5f48, 0xb87a22, 0x39424c, 0x6b2f45];
  CBZ.registerFacade("warehouse", {
    label: "Distribution Shed", structure: "steel", skin: { field: "metal", trim: "metal" }, maxStoreys: 3, minStoreys: 99, window: "steel", canopy: false, door: "office",
    build: function (ctx, F) {
      const H = ctx.rTop, pp = Math.max(0.6, ctx.pp || 0.6), top = H + pp;
      const wall = (ctx.pal && ctx.pal.wall) || ctx.color, acc = tone(ctx, F, LIVERY[(ctx.hash(0x3a1) * LIVERY.length) | 0]);
      const RIB = F.shade(wall, 0.84), BASE = F.faced(ctx, tone(ctx, F, KERB), "concrete"), DK = tone(ctx, F, STEEL), PIPE = F.shade(wall, 0.7);
      const GL = F.glass(ctx, tone(ctx, F, GLASS));
      F.windowFrame(ctx, 0x2e3236);
      const cyF = H + (pp - 0.35) / 2, hF = pp + 0.35;
      for (const f of F.faces(ctx)) {
        const front = f.s === ctx.doorSide, back = (f.s ^ 1) === ctx.doorSide;
        const n = bayNo(ctx, f, 6), step = f.span / n, cuts = [], doors = [];
        const holes = [], podT = front ? 0 : null, podW = Math.min(step, 7.2) - 0.3;
        if (front) {
          cuts.push([podT - podW / 2, podT + podW / 2]);
          for (let i = 0; i < n; i++) if (i % 3 === 1 && 2 * i !== n - 1) doors.push(bayAt(f, n, i));
        } else if (back && !ctx.grid && n > 3) doors.push(bayAt(f, n, 1));
        const Hd = Math.min(4.4, H - 2.9), Wd = Math.min(4.6, step * 0.76);
        for (const t of doors) {
          if (Hd < 2.6 || podT != null && Math.abs(t - podT) < podW / 2 + Wd / 2 + 0.4) continue;
          roller(ctx, F, f, t, Wd, Hd);
          cuts.push([t - Wd / 2 - 0.2, t + Wd / 2 + 0.2]);
          if (front) {                                              // a rain hood on brackets, a lamp under its lip
            const y = Hd + 0.78;
            F.box(ctx, f, t, y, Wd + 1.0, 0.1, 1.15, acc); F.box(ctx, f, t, y, Wd + 1.04, 0.24, 0.05, DK, 1.15);
            for (const s of [-1, 1]) F.box(ctx, f, t + s * (Wd / 2 + 0.36), y - 0.3, 0.08, 0.5, 0.4, DK);
            if (ctx.lamp) { const q = f.out * (f.halfN + 0.9); if (f.horiz) ctx.lamp(t, y - 0.12, q, 0.1, 0xfff0d0); else ctx.lamp(q, y - 0.12, t, 0.1, 0xfff0d0); }
          }
        }
        for (const r of runs(f.span / 2 + 0.1, cuts)) {
          F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 0.5, r[1] - r[0], 1.0, 0.1, BASE);
          F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 1.03, r[1] - r[0], 0.06, 0.14, DK);
        }
        // the frames show as a flashing over each sheet joint
        for (let i = 0; i <= n; i++) {
          const t = -f.span / 2 + i * step, e = i === 0 || i === n, w = e ? 0.34 : 0.16;
          F.rib(ctx, f, e ? t - Math.sign(t) * 0.12 : t, 1.06, H - 0.35, w, 0.06, RIB);
        }
        // the lights under the eaves: every other bay, as the shed's own steel makes them
        if (H > 5.6) for (let i = 0; i < n; i += 2) {
          const t = bayAt(f, n, i);
          if (front && !ctx.grid && Math.abs(t) < podW / 2 + 0.4) continue;
          glazing(ctx, F, f, t, H - 2.4, H - 1.3, step * 0.84, DK, 1.7, GL);
          holes.push({ t0: t - step * 0.42, t1: t + step * 0.42, y0: H - 2.4, y1: H - 1.3 });
        }
        // fascia, gutter and pipes
        F.box(ctx, f, 0, cyF, f.span + 0.2, hF, 0.1, acc);
        F.box(ctx, f, 0, H - 0.44, f.span + 0.5, 0.18, 0.24, DK);
        for (let i = 1; i < n; i += 2) {
          const t = -f.span / 2 + i * step; let clear = true;
          for (const c of cuts) if (t > c[0] - 0.75 && t < c[1] + 0.75) clear = false;
          if (clear) downpipe(ctx, F, f, t, H - 0.5, 0.1, PIPE);
        }
        if (front) {
          // THE OFFICE END: two floors of glass in a frame that stands out of the cladding
          const h = Math.min(H - 2.75, 3.5), D = 0.55;
          for (const s of [-1, 1]) F.rib(ctx, f, podT + s * (podW / 2 - 0.16), 0, h, 0.32, D, acc);
          F.box(ctx, f, podT, h + 0.15, podW, 0.34, 1.15, acc);
          const dw = 0.95, w = podW / 2 - 0.4 - dw;
          if (w > 0.6) for (const s of [-1, 1]) {
            const t = podT + s * (dw + w / 2);
            F.box(ctx, f, t, 0.42, w, 0.84, 0.12, BASE);
            glazing(ctx, F, f, t, 0.95, Math.min(2.5, h - 0.4), w - 0.1, DK, 1.2, GL);
            holes.push({ t0: t - w / 2 + 0.05, t1: t + w / 2 - 0.05, y0: 0.95, y1: Math.min(2.5, h - 0.4) });
          }
          named(ctx, F, f, cyF, hF - 0.2, Math.min(f.span - 1.4, 16), 0.11, acc);
        }
        skin(ctx, F, f, holes, wall, "metal");
      }
      coping(ctx, F, top, 0.16, DK);
      if (!ctx.grid && !ctx.openRoof) roof(ctx, F, H, wall);
    },
  });
  // roof lights in rows and the units that serve the floor below
  function roof(ctx, F, y, wall) {
    const R = F.roof(ctx), alongX = R.w >= R.d, L = alongX ? R.w : R.d, D = alongX ? R.d : R.w, back = ctx.doorSide === 0 || ctx.doorSide === 2 ? 1 : -1;
    const at = function (a, b) { return alongX ? [R.cx + a, R.cz + b] : [R.cx + b, R.cz + a]; };
    const n = Math.max(2, Math.round(L / 9));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const p = at(((i + 0.5) / n - 0.5) * L * 0.86, s * D * 0.36);
      ctx.dbox(p[0], y + 0.14, p[1], alongX ? 2.6 : 1.3, 0.28, alongX ? 1.3 : 2.6, F.shade(wall, 0.7));
      ctx.dbox(p[0], y + 0.32, p[1], alongX ? 2.45 : 1.15, 0.08, alongX ? 1.15 : 2.45, 0x7f97a6);
    }
    for (const u of [-0.3, 0.28]) {
      const p = at(u * L, back * D * 0.17);
      ctx.dbox(p[0], y + 0.7, p[1], alongX ? 2.2 : 1.1, 1.36, alongX ? 1.1 : 2.2, 0x8b887f);
      if (ctx.fix) ctx.fix("rtu", p[0], y, p[1], alongX ? 0 : 1, alongX ? 1 : 0);
    }
  }

  // -------------------------------------------------------------- the brick works
  CBZ.registerFacade("brickworks", {
    label: "Brick Works", structure: "brick", skin: { field: "brick", trim: "stone" }, maxStoreys: 4, minStoreys: 99, window: "loft", canopy: false, door: "lobby", leaf: "timber",
    build: function (ctx, F) {
      const H = ctx.rTop, pp = Math.max(0.4, ctx.pp || 0.6), top = H + pp, wall = (ctx.pal && ctx.pal.wall) || ctx.color;
      const PIER = F.faced(ctx, F.shade(wall, 0.96), "brick"), CORB = F.faced(ctx, F.shade(wall, 0.88), "brick"), BLUE = F.faced(ctx, F.shade(F.mix(wall, 0x33363c, 0.7), ctx.grid ? 1 : 0.8), "brick");
      const SILL = tone(ctx, F, 0xb9b0a0), IRON = tone(ctx, F, 0x2d3033);
      const rows = ctx.grid ? Math.max(1, Math.round(H / 4.4)) : ctx.storeys, fl = H / rows;
      for (const f of F.faces(ctx)) {
        const holes = [], front = f.s === ctx.doorSide, n = bayNo(ctx, f, 3.4), step = f.span / n, k = 2, dt = front ? 0 : null;
        for (let i = 0; i <= n; i += k) {
          const t = -f.span / 2 + i * step, e = Math.abs(t) > f.span / 2 - 0.1, w = e ? 0.9 : 0.62;
          if (front && Math.abs(t - dt) < 1.9) continue;
          F.rib(ctx, f, e ? t - Math.sign(t) * (w / 2 - 0.22) : t, 0, H - 0.55, w, 0.22, PIER);
          F.box(ctx, f, e ? t - Math.sign(t) * (w / 2 - 0.22) : t, H - 0.7, w + 0.14, 0.3, 0.28, SILL);
        }
        for (const r of runs(f.span / 2 + 0.28, front ? [[dt - 1.35, dt + 1.35]] : [])) F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 0.45, r[1] - r[0], 0.9, 0.28, BLUE);
        // a sill course to each floor of windows, a wall plate on each tie between them
        for (let q = 0; q < rows; q++) {
          if (!ctx.grid) {
            for (let i = 0; i < n; i++) {
              const t = bayAt(f, n, i), y0 = q * fl + Math.max(1.1, fl * 0.27), y1 = q * fl + fl * 0.83;
              if (front && q === 0 && Math.abs(t) < 2.2) continue;
              holes.push({ t0: t - 0.75, t1: t + 0.75, y0: y0, y1: y1 });
              F.box(ctx, f, t, y1 + 0.13, 1.9, 0.26, 0.09, SILL); F.box(ctx, f, t, y0 - 0.07, 1.8, 0.14, 0.14, SILL);
            }
          }
          if (q > 0) {
            F.box(ctx, f, 0, q * fl + 0.12, f.span + 0.24, 0.2, 0.12, CORB);
            if (!ctx.lite) for (let i = 0; i <= n; i += k) { const t = -f.span / 2 + i * step; if (Math.abs(t) < f.span / 2 - 1 && !(front && Math.abs(t - dt) < 1.9)) { F.box(ctx, f, t, q * fl + 0.12, 0.42, 0.1, 0.27, IRON); F.box(ctx, f, t, q * fl + 0.12, 0.1, 0.42, 0.27, IRON); } }
          }
        }
        skin(ctx, F, f, holes, wall, "brick");
        // the eaves: three oversailing courses, dentils under them, the gutter on top
        for (let c = 0; c < 3; c++) F.box(ctx, f, 0, H - 0.34 + c * 0.16, f.span + 2 * (0.16 + c * 0.09), 0.16, 0.16 + c * 0.09, c === 2 ? SILL : CORB);
        if (!ctx.lite) for (let i = 0, m = Math.round(f.span / 0.9); i < m; i++) F.box(ctx, f, (i + 0.5) * f.span / m - f.span / 2, H - 0.5, 0.3, 0.18, 0.2, CORB);
        for (const s of [-1, 1]) downpipe(ctx, F, f, s * (f.span / 2 - 1.25), H - 0.55, 0.02, IRON);
        if (front) {
          // the gateway: piers, a stone lintel with the firm on it
          for (const s of [-1, 1]) { F.rib(ctx, f, dt + s * 1.35, 0, 3.0, 0.6, 0.34, PIER); F.box(ctx, f, dt + s * 1.35, 0.4, 0.72, 0.8, 0.4, SILL); }
          F.box(ctx, f, dt, 3.35, 3.9, 0.7, 0.42, SILL); F.box(ctx, f, dt, 3.76, 4.2, 0.14, 0.56, SILL);
          named(ctx, F, f, 3.35, 0.56, 3.7, 0.43, SILL);
        }
      }
      coping(ctx, F, top, 0.12, SILL);
      if (!ctx.grid && !ctx.openRoof) roof(ctx, F, H, wall);
    },
  });

  // ---------------------------------------------------------------- shops in a row, a store, a mall
  const TRADE = [0x21503a, 0x7a2424, 0x23345c, 0x2a2a2d, 0xa0561c, 0x1f5a66];
  CBZ.registerFacade("retail", {
    label: "Shopping Row", structure: "masonry", skin: { field: "render", trim: "stone" }, maxStoreys: 3, minStoreys: 99, window: "storefront", canopy: false,
    build: function (ctx, F, spec) {
      const H = ctx.rTop, pp = Math.max(0.8, ctx.pp || 1.1), top = H + pp, wall = (ctx.pal && ctx.pal.wall) || ctx.color, big = !!(spec && spec.big), shops = spec && spec.shops != null ? spec.shops : 1 << ctx.doorSide;
      const PIER = F.faced(ctx, F.mix(F.shade(wall, 0.72), tone(ctx, F, 0x7b5a48), 0.6), "brick"), CAP = F.shade(wall, 1.1), DK = tone(ctx, F, STEEL), BASE = tone(ctx, F, 0x6f6a63);
      const gTop = Math.min(3.3, ctx.FH - 0.75), fTop = Math.min(gTop + 1.7, ctx.FH - 0.12), seed = ctx.hash(0x7b2);
      for (const f of F.faces(ctx)) {
        const front = f.s === ctx.doorSide, shop = !!(shops & (1 << f.s)), n = bayNo(ctx, f, 3.2), step = f.span / n, k = shop ? 2 : Math.max(1, Math.round(7 / step));
        const bigT = front && big ? 0 : null, bigW = Math.min(11, f.span * 0.4);
        const inBig = function (t) { return bigT != null && Math.abs(t - bigT) < bigW / 2 + 0.35; };
        for (let i = 0; i <= n; i += k) {
          const t = bayAt(f, n, i - 0.5), e = Math.abs(t) > f.span / 2 - 0.1, w = e ? 1.1 : 0.62, at = e ? t - Math.sign(t) * (w / 2 - 0.24) : t;
          if (inBig(t) || !ctx.grid && front && Math.abs(t) < 1.6) continue;
          F.rib(ctx, f, at, 0, e ? top : gTop + 1.52, w, 0.24, PIER);
          if (!ctx.lite) F.box(ctx, f, at, 0.32, w + 0.1, 0.64, 0.3, BASE);
          F.box(ctx, f, at, (e ? top - 0.1 : gTop + 1.6), w + 0.16, 0.18, 0.32, CAP);
        }
        // each shop's lit box between two piers (a unit is two bays wide)
        if (shop) for (let i = 0; i + 1 < n + 0.5; i += 2) {
          const a = i, b = Math.min(n, i + 2), t0 = bayAt(f, n, (a + b) / 2 - 0.5), w0 = (b - a) * step - 1.3;
          // (one firm has one colour along its whole front; its portal cuts the boxes it stands in)
          let lo = t0 - w0 / 2, hi = t0 + w0 / 2;
          if (bigT != null) { if (t0 > 0) lo = Math.max(lo, bigW / 2); else hi = Math.min(hi, -bigW / 2); }
          const w = hi - lo, t = (lo + hi) / 2;
          if (w < 0.6 || !big && ctx.hash(0x900 + i + f.s * 64) < 0.12) continue;
          const c = tone(ctx, F, TRADE[((big ? seed : ctx.hash(0x500 + i + f.s * 64)) * TRADE.length) | 0]);
          F.box(ctx, f, t, gTop + 0.98, w, 0.84, 0.2, c); if (!ctx.lite) F.box(ctx, f, t, gTop + 0.52, w + 0.06, 0.07, 0.23, DK); F.box(ctx, f, t, gTop + 1.44, w + 0.06, 0.07, 0.23, DK);
        }
        // the canopy hangs off the wall under the boxes
        if (shop) for (const r of runs(f.span / 2 - 0.5, bigT != null ? [[-bigW / 2, bigW / 2]] : [])) {
          F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, gTop + 0.36, r[1] - r[0], 0.1, 1.05, CAP); F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, gTop + 0.36, r[1] - r[0], 0.22, 0.06, DK, 1.05);
        }
        if (!shop) {
          F.box(ctx, f, 0, 0.35, f.span + 0.2, 0.7, 0.1, BASE);
          const back = (f.s ^ 1) === ctx.doorSide;
          if (back) { const t = bayAt(f, n, Math.min(n - 1, 1)); if (f.span > 12) roller(ctx, F, f, t, Math.min(3.2, step * k - 1), 3.2); }
          else for (const s of [-1, 1]) downpipe(ctx, F, f, s * (f.span / 2 - 1.6), H - 0.2, 0.02, F.shade(wall, 0.7));
        }
        // the parapet: a band of smooth render over a shadow line, a cornice at its foot
        F.box(ctx, f, 0, (H + 0.2 + top) / 2, f.span + 0.16, top - H - 0.2, 0.08, CAP);
        F.box(ctx, f, 0, H + 0.12, f.span + 0.4, 0.16, 0.2, DK);
        if (front) {
          if (bigT != null) {
            // THE WAY IN: a portal one finds from the far end of the car park
            const pH = top + (ctx.grid ? 1.6 : 1.1), leg = 1.1, P = 0.95, c = tone(ctx, F, TRADE[(seed * TRADE.length) | 0]), beam = Math.min(5.4, H * 0.66);
            for (const s of [-1, 1]) { F.rib(ctx, f, bigT + s * (bigW / 2 - leg / 2), 0, pH, leg, P, PIER); F.box(ctx, f, bigT + s * (bigW / 2 - leg / 2), 0.4, leg + 0.12, 0.8, P + 0.06, BASE); }
            F.box(ctx, f, bigT, (beam + pH) / 2, bigW - 2 * leg, pH - beam, P - 0.18, c);
            F.box(ctx, f, bigT, beam - 0.12, bigW - 2 * leg, 0.24, 1.15, DK);
            F.box(ctx, f, bigT, pH + 0.09, bigW + 0.3, 0.2, P + 0.16, CAP);
            named(ctx, F, f, (beam + pH) / 2 + 0.1, Math.min(2.2, (pH - beam) * 0.62), bigW - 2 * leg - 0.6, P - 0.17, c);
          } else {
            const w = Math.min(f.span - 3, 14);
            named(ctx, F, f, Math.min(H - 0.42, fTop + (H - fTop) / 2), Math.min(0.78, H - fTop - 0.1), w, 0.03, wall);
          }
        }
      }
      coping(ctx, F, top, 0.14, DK);
      if (!ctx.grid && !ctx.openRoof) roof(ctx, F, H, wall);
    },
  });

  // ------------------------------------------------------------ what the public owns
  CBZ.registerFacade("civichall", {
    label: "Public Building", structure: "masonry", skin: { field: "ashlar", trim: "stone" }, maxStoreys: 12, minStoreys: 99, window: "civic", canopy: false, door: "lobby", leaf: "timber",
    build: function (ctx, F, spec) {
      const use = (spec && spec.use) || "", brick = !!(spec && spec.brick), church = use === "church", H = ctx.rTop, top = H + (ctx.pp || 0);
      const wall = (ctx.pal && ctx.pal.wall) || ctx.color, ST = ctx.storeys, FH = ctx.FH;
      const BODY = F.faced(ctx, F.shade(wall, brick ? 0.95 : 1.05), brick ? "brick" : "ashlar"), STONE = brick ? tone(ctx, F, 0xcdc3b0) : F.shade(wall, 1.12), PLINTH = brick ? tone(ctx, F, 0xa79f90) : F.shade(wall, 0.84);
      const LEAD = tone(ctx, F, 0x44484c);
      for (const f of F.faces(ctx)) {
        const front = f.s === ctx.doorSide, n = bayNo(ctx, f, 3.2), step = f.span / n, k = church ? 1 : brick ? 2 : 1;
        const dt = front ? 0 : null, gate = Math.min(2.2, step * 0.72) + 0.9;
        const free = function (t, w) { return dt == null || Math.abs(t - dt) > gate + w / 2 - 0.4; };
        const W = church ? 0.7 : brick ? 0.55 : 0.66, P = church ? 0.6 : brick ? 0.16 : 0.26, y1 = H - (church ? 0.9 : 0.75);
        for (let i = 0; i <= n; i += k) {
          const t = -f.span / 2 + i * step, e = i === 0 || i === n, at = e ? t - Math.sign(t) * (W / 2 - P * 0.5) : t;
          if (!free(t, W)) continue;
          if (church && ctx.lite) F.rib(ctx, f, at, 0, y1, W, P * 0.8, BODY);
          else if (church) {                               // a buttress in two stages, a weathered slope on each
            const m = H * 0.56;
            F.rib(ctx, f, at, 0, m, W, P, BODY); F.rib(ctx, f, at, m, y1, W * 0.8, P * 0.55, BODY);
            for (let q = 0; q < 3; q++) { F.box(ctx, f, at, m + 0.06 + q * 0.12, W + 0.06, 0.12, P * (0.98 - q * 0.14), STONE); F.box(ctx, f, at, y1 + 0.06 + q * 0.12, W * 0.8 + 0.06, 0.12, P * (0.53 - q * 0.14), STONE); }
          } else {
            F.rib(ctx, f, at, brick ? 0 : FH > 4.5 ? 1.0 : FH - 0.1, y1, W, P, BODY);
            if (!brick && !ctx.lite) { const b = FH > 4.5 ? 1.0 : FH - 0.1; F.box(ctx, f, at, b + 0.16, W + 0.2, 0.32, P + 0.1, STONE); F.box(ctx, f, at, y1 - 0.2, W + 0.12, 0.14, P + 0.07, STONE); F.box(ctx, f, at, y1 - 0.02, W + 0.26, 0.2, P + 0.13, STONE); }
          }
        }
        for (const r of runs(f.span / 2 + 0.2, front ? [[dt - gate, dt + gate]] : [])) { F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 0.42, r[1] - r[0], 0.84, 0.2, PLINTH); if (!ctx.lite) F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 0.88, r[1] - r[0], 0.1, 0.26, STONE); }
        if (!ctx.grid) {                                    // a window to a bay: tall on the main floors, lancets in a church
          const holes = [], ww = church ? Math.min(1.1, step - 1.4) : Math.min(1.6, step - W - 0.7);
          for (let i = 0; i < n; i++) for (let q = 0; q < (church ? 1 : ST); q++) {
            const t = -f.span / 2 + (i + 0.5) * step, y0 = q * FH + (q ? 0.75 : church ? 1.7 : 1.15), y1 = church ? H - 1.6 : (q + 1) * FH - 0.7;
            if (ww < 0.6 || y1 - y0 < 0.8 || q === 0 && !free(t, ww)) continue;
            holes.push({ t0: t - ww / 2, t1: t + ww / 2, y0: y0, y1: y1 });
            F.box(ctx, f, t, y0 - 0.08, ww + 0.36, 0.16, 0.16, STONE); F.box(ctx, f, t, y1 + 0.12, ww + 0.4, 0.24, 0.1, STONE); F.box(ctx, f, t, y1 + 0.14, 0.26, 0.32, 0.15, STONE);
          }
          skin(ctx, F, f, holes, wall, brick ? "brick" : "ashlar");
        }
        if (!church) {
          for (let q = 1; q < ST; q++) F.box(ctx, f, 0, q * FH + 0.02, f.span + 0.24, q === 1 ? 0.3 : 0.14, q === 1 && !brick ? 0.34 : 0.12, STONE);
          // the entablature: architrave, frieze, dentils, cornice
          F.box(ctx, f, 0, H - 0.5, f.span + 0.6, 0.2, 0.3, STONE);
          F.box(ctx, f, 0, H - 0.05, f.span + 0.96, 0.16, 0.48, STONE); F.box(ctx, f, 0, H + 0.09, f.span + 1.16, 0.12, 0.58, STONE);
          if (!ctx.lite) for (let i = 0, m = Math.round(f.span / 0.7); i < m; i++) F.box(ctx, f, (i + 0.5) * f.span / m - f.span / 2, H - 0.22, 0.32, 0.2, 0.4, STONE);
          if (!front) for (const s of [-1, 1]) downpipe(ctx, F, f, s * (f.span / 2 - 1.1), H - 0.6, 0.02, LEAD);
        } else if (!front) { F.box(ctx, f, 0, H - 0.1, f.span + 0.3, 0.2, 0.2, STONE); }
        if (!front) continue;
        // ---- the porch ----
        const pw = gate * 2 - 0.5, head = Math.min(3.05, FH - 0.35), D = 1.1;
        for (const s of [-1, 1]) {
          F.rib(ctx, f, dt + s * (pw / 2 - 0.3), 0, head, 0.6, church ? 0.85 : 0.42, church ? BODY : STONE);
          F.box(ctx, f, dt + s * (pw / 2 - 0.3), 0.3, 0.74, 0.6, church ? 0.92 : 0.5, STONE);
          if (!church) {
            const q = f.out * (f.halfN + D - 0.26), x = f.horiz ? dt + s * (pw / 2 - 0.3) : q, z = f.horiz ? q : dt + s * (pw / 2 - 0.3);
            ctx.dbox(x, 0.12, z, 0.56, 0.24, 0.56, STONE); ctx.column(x, 0.24, z, 0.2, head - 0.44, STONE, 12); ctx.dbox(x, head - 0.1, z, 0.54, 0.2, 0.54, STONE);
          }
        }
        if (church) for (let q = 0; q < 8; q++) F.box(ctx, f, dt, head + 0.12 + q * 0.24, (pw + 0.3) * (1 - q / 8), 0.25, 0.9, q % 2 ? STONE : BODY);
        else {
          F.box(ctx, f, dt, head + 0.28, pw + 0.1, 0.56, D, STONE); F.box(ctx, f, dt, head + 0.62, pw + 0.4, 0.14, D + 0.08, STONE);
          named(ctx, F, f, ctx.pp > 0.7 ? H + 0.16 + (top - H - 0.16) / 2 : head + 0.28, ctx.pp > 0.7 ? Math.min(0.72, top - H - 0.2) : 0.44, ctx.pp > 0.7 ? Math.min(f.span - 2, 14) : pw - 0.2, ctx.pp > 0.7 ? 0.09 : D + 0.01, STONE);
          if (!F.gable(ctx, f, dt, head + 0.69, pw + 0.2, 0.85, D - 0.1, STONE, STONE)) for (let q = 0; q < 4; q++) F.box(ctx, f, dt, head + 0.79 + q * 0.2, (pw + 0.2) * (1 - (q + 0.4) / 4.4), 0.2, D - 0.1, STONE);
        }
      }
      if (!church && ctx.pp > 0.5) { for (const f of F.faces(ctx)) F.box(ctx, f, 0, (H + 0.15 + top) / 2, f.span + 0.1, top - H - 0.15, 0.08, STONE); coping(ctx, F, top, 0.16, STONE); }
    },
  });

  /* A CANOPY HUNG OFF THE WALL: a slab `D` deep, its edge in the house colour, a lamp in its soffit every three metres, on
     rods that rake back to the wall `up` above it (0: none), none within `clear` of the middle, where a name is. Nothing
     stands under it, so nothing is in anybody's way. */
  function hung(ctx, F, f, t, y, W, D, edge, eh, up, clear) {
    const DK = tone(ctx, F, STEEL), y1 = y + 0.06 + up;
    F.box(ctx, f, t, y, W, 0.12, D, F.shade(edge, 0.55));
    F.box(ctx, f, t, y + 0.02, W + 0.1, eh, 0.07, edge, D);
    for (const s of [-1, 1]) F.box(ctx, f, t + s * (W / 2 + 0.015), y + 0.02, 0.07, eh, D, edge);
    const m = Math.max(1, Math.round(W / 4.5));
    for (let i = 0; i <= m; i++) {
      const a = t + (i / m - 0.5) * (W - 0.7);
      if (!up || Math.abs(a - t) < clear) continue;
      if (f.horiz) { if (ctx.beam) ctx.beam(a, y + 0.06, f.out * (f.halfN + D * 0.82), a, y1, f.out * f.halfN, 0.05, 0.05, 1, 0, DK); }
      else if (ctx.beam) ctx.beam(f.out * (f.halfN + D * 0.82), y + 0.06, a, f.out * f.halfN, y1, a, 0.05, 0.05, 0, 1, DK);
      F.box(ctx, f, a, y1, 0.16, 0.3, 0.06, DK);
    }
    if (ctx.lamp) for (let i = 0, k = Math.max(1, Math.round(W / (ctx.lite ? 7 : 3))); i < k; i++) {
      const a = t + ((i + 0.5) / k - 0.5) * W, q = f.out * (f.halfN + D * 0.55);
      if (f.horiz) ctx.lamp(a, y - 0.07, q, 0.09, 0xfff0d0); else ctx.lamp(q, y - 0.07, a, 0.09, 0xfff0d0);
    }
  }
  // how high a canopy hangs: clear of the head of the door it is over
  const over = function (ctx) { return Math.max(2.62, (ctx.doorH || 2.3) + 0.3); };
  // is a ground-floor window on this side wall in front of the back rooms (city/buildings.js cuts none there)
  function behind(ctx, f, t, w) {
    if (f.s === ctx.doorSide) return false;
    if ((f.s ^ 1) === ctx.doorSide) return true;
    const deep = f.span, back = ctx.doorSide === 0 || ctx.doorSide === 2 ? 1 : -1;
    return t * back + w / 2 > deep / 2 - Math.min(4.2, deep * 0.32);
  }

  // ------------------------------------------------------------------ the hospital
  CBZ.registerFacade("hospital", {
    label: "Hospital", structure: "concrete", skin: { field: "render", trim: "stone" }, maxStoreys: 14, minStoreys: 99, window: "steel", canopy: false, door: "office", ownFront: true,
    build: function (ctx, F) {
      const H = ctx.rTop, pp = Math.max(0.9, ctx.pp || 0.9), top = H + pp, FH = ctx.FH, ST = ctx.storeys;
      const wall = tone(ctx, F, 0xe2e0d8), BAND = F.shade(wall, 1.12), PLINTH = F.faced(ctx, tone(ctx, F, 0x7d7a74), "concrete"), BLUE = tone(ctx, F, 0x2f5c84), PANEL = tone(ctx, F, 0x8fb0b4), RED = tone(ctx, F, 0xa8231b), DK = tone(ctx, F, 0x4a5157);
      const GL = F.glass(ctx, tone(ctx, F, GLASS)), y0c = over(ctx), gy = Math.min(y0c - 0.32, FH - 0.6);
      F.windowFrame(ctx, 0x5a6167);
      for (const f of F.faces(ctx)) {
        const front = f.s === ctx.doorSide, n = bayNo(ctx, f, 3.4), step = f.span / n, ww = Math.min(1.9, step - 1.0), holes = [], cuts = [];
        // the bay an ambulance backs up to is at the right-hand end, where the front is long enough for one
        const amb = front && f.span >= 12.5, aw = f.span < 18 ? 2.9 : 3.5, right = f.s === 1 || f.s === 2 ? 1 : -1, at = right * (f.span / 2 - aw / 2 - 1.15);
        // the H stands where the end bay of the top floor would have its window
        const nameW = Math.min(f.span - (amb ? 5 : 2), 6.4), endBay = front && ST > 1 && f.span > 11 ? right > 0 ? 0 : n - 1 : -1;
        if (front) {
          cuts.push([-1.15, 1.15]);
          if (amb) {
            const ah = Math.min(2.75, FH - 0.62);
            roller(ctx, F, f, at, aw, ah, 0xb9c0c2); cuts.push([at - aw / 2 - 0.7, at + aw / 2 + 0.7]);
          }
          // the lobby: glass from a low sill to the canopy on both sides of the doors
          const lim = amb ? Math.abs(at) - aw / 2 - 0.95 : f.span / 2 - 0.9;
          for (const s of [-1, 1]) {
            const a = 1.35, b = s === right ? lim : Math.min(f.span / 2 - 0.9, 1.35 + 7), w = b - a;
            if (w < 0.9) continue;
            glazing(ctx, F, f, s * (a + b) / 2, 0.5, gy, w, DK, 1.5, GL);
            holes.push({ t0: s > 0 ? a : -b, t1: s > 0 ? b : -a, y0: 0.5, y1: gy });
          }
        }
        // the wards: a window to a bay, a coloured panel under it, a fin that keeps the low sun off the beds
        for (let q = 0; q < ST; q++) for (let i = 0; i < n; i++) {
          const t = -f.span / 2 + (i + 0.5) * step, y0 = q * FH + 1.0, y1 = (q + 1) * FH - 0.62;
          if (ww < 0.7 || q === ST - 1 && i === endBay || q === 0 && (front || behind(ctx, f, t, ww))) continue;
          holes.push({ t0: t - ww / 2, t1: t + ww / 2, y0: y0, y1: y1 });
          F.box(ctx, f, t, y0 - 0.05, ww + 0.16, 0.1, 0.17, BAND);
          F.box(ctx, f, t, q * FH + 0.55, ww, 0.72, 0.065, PANEL);
          if (!ctx.lite) { F.box(ctx, f, t, y1 + 0.06, ww + 0.16, 0.1, 0.42, BAND); F.rib(ctx, f, t + ww / 2 + 0.04, q * FH + 0.2, y1 + 0.11, 0.08, 0.42, BAND); }
        }
        for (const r of runs(f.span / 2 + 0.1, cuts)) F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 0.2, r[1] - r[0], 0.4, 0.1, PLINTH);
        for (let q = 1; q <= ST; q++) F.box(ctx, f, 0, q * FH - 0.02, f.span + 0.16, q === 1 && front ? 0.1 : 0.18, 0.08, BAND);
        for (const s of front ? [] : [-1, 1]) downpipe(ctx, F, f, s * (f.span / 2 - 0.45), H - 0.15, 0.03, F.shade(wall, 0.8));
        // the plinth, the skin, the parapet
        skin(ctx, F, f, holes, wall, "render");
        F.box(ctx, f, 0, (H + 0.12 + top) / 2, f.span + 0.12, top - H - 0.12, 0.06, BAND);
        if (!front) continue;
        const D = 1.9, cw = Math.min(amb ? 2 * (Math.abs(at) - aw / 2 - 0.95) : f.span - 1.2, 8);
        hung(ctx, F, f, 0, y0c, cw, D, BLUE, 0.3, 0, 0);
        // the name stands on the canopy's front edge, where nothing hides it from the pavement
        const nw = Math.min(nameW, cw - 0.4), ny = y0c + 0.54;
        F.box(ctx, f, 0, ny, nw + 0.12, 0.76, 0.08, DK, D - 0.06); named(ctx, F, f, ny, 0.68, nw, D + 0.025, BLUE);
        ctx.__sign.awn = false;
        if (amb) {
          const ay = Math.min(FH - 0.16, 3.1) + 0.12;
          F.box(ctx, f, at, ay, aw + 1.3, 0.14, 2.1, DK);
          F.box(ctx, f, at, ay + 0.2, aw + 1.4, 0.62, 0.1, RED, 2.1);
          for (const s of [-1, 1]) F.box(ctx, f, at + s * (aw / 2 + 0.65), ay + 0.2, 0.1, 0.62, 2.1, RED);
          if (ctx.words) ctx.words(f, at, ay + 0.2, aw + 1.3, 0.54, 2.212, "Emergency", { style: "letters", panel: 0x6f1611, face: 0xf4f1ea, trim: 0x3a0d0a, letter: 0.32 });
          if (ctx.lamp) for (const s of [-1, 1]) { const q = f.out * (f.halfN + 1.2), a = at + s * aw * 0.28; if (f.horiz) ctx.lamp(a, ay - 0.1, q, 0.1, 0xfff0d0); else ctx.lamp(q, ay - 0.1, a, 0.1, 0xfff0d0); }
        }
        // the white H on blue, high on the other end, read from the end of the street
        if (endBay >= 0) {
          const t = -right * (f.span - step) / 2, y = H - FH / 2 + 0.1, W = tone(ctx, F, 0xf2f2ee);
          F.box(ctx, f, t, y, 1.72, 1.72, 0.14, W); F.box(ctx, f, t, y, 1.6, 1.6, 0.17, BLUE);
          for (const s of [-1, 1]) F.box(ctx, f, t + s * 0.36, y, 0.2, 1.05, 0.2, W);
          F.box(ctx, f, t, y, 0.54, 0.2, 0.2, W);
        }
      }
      coping(ctx, F, top, 0.1, DK);
      if (!ctx.grid && !ctx.openRoof) roof(ctx, F, H, wall);
    },
  });

  // --------------------------------------------------------------- the bus station
  CBZ.registerFacade("transit", {
    label: "Bus Station", structure: "brick", skin: { field: "brick", trim: "stone" }, maxStoreys: 3, minStoreys: 99, window: "steel", canopy: false, door: "office", ownFront: true,
    build: function (ctx, F) {
      const H = ctx.rTop, pp = Math.max(0.9, ctx.pp || 0.9), top = H + pp, FH = ctx.FH, ST = ctx.storeys;
      const wall = tone(ctx, F, 0x9a5b45), PIER = F.faced(ctx, F.shade(wall, 0.92), "brick"), STONE = tone(ctx, F, 0xcfc6b4), TEAL = tone(ctx, F, 0x1f6f78), DK = tone(ctx, F, 0x343a3f), BASE = F.faced(ctx, tone(ctx, F, 0x77726a), "concrete");
      const GL = F.glass(ctx, tone(ctx, F, GLASS)), yc = over(ctx) + 0.02, gy = Math.min(yc - 0.32, FH - 0.6);
      F.windowFrame(ctx, 0x2c3237);
      for (const f of F.faces(ctx)) {
        const front = f.s === ctx.doorSide, n = bayNo(ctx, f, 4.4), step = f.span / n, W = 0.62, gw = step - W - 0.3, holes = [];
        for (let i = 0; i <= n; i++) {
          const t = -f.span / 2 + i * step, e = i === 0 || i === n, a = e ? t - Math.sign(t) * (W / 2 - 0.16) : t;
          F.rib(ctx, f, a, 0, H + 0.05, W, 0.18, PIER); F.box(ctx, f, a, 0.3, W + 0.1, 0.6, 0.24, BASE); F.box(ctx, f, a, H - 0.02, W + 0.14, 0.16, 0.26, STONE);
        }
        for (let q = 0; q < ST; q++) for (let i = 0; i < n; i++) {
          const t = -f.span / 2 + (i + 0.5) * step, y1 = q === 0 ? front ? gy : FH - 0.62 : (q + 1) * FH - 0.62, y0 = q * FH + (q ? 0.7 : 0.55);
          if (front && q === 0 && 2 * i === n - 1) {                 // side lights by the doors
            const w = gw / 2 - 1.1;
            if (w > 0.45) for (const s of [-1, 1]) { const m = s * (1.1 + w / 2); glazing(ctx, F, f, m, y0, y1, w, DK, 1.4, GL); holes.push({ t0: m - w / 2, t1: m + w / 2, y0: y0, y1: y1 }); }
            continue;
          }
          if (gw < 0.9 || q === 0 && behind(ctx, f, t, gw)) continue;
          glazing(ctx, F, f, t, y0, y1, gw, DK, 1.25, GL);
          holes.push({ t0: t - gw / 2, t1: t + gw / 2, y0: y0, y1: y1 });
          F.box(ctx, f, t, y1 + 0.2, gw + 0.3, 0.22, 0.1, STONE);
        }
        for (const r of runs(f.span / 2 + 0.06, front ? [[-1.05, 1.05]] : [])) F.box(ctx, f, (r[0] + r[1]) / 2 + 0.0001, 0.2, r[1] - r[0], 0.4, 0.12, BASE);
        skin(ctx, F, f, holes, wall, "brick");
        for (let q = 1; q < ST; q++) F.box(ctx, f, 0, q * FH + 0.1, f.span + 0.1, 0.24, 0.1, STONE);
        F.box(ctx, f, 0, H + 0.14, f.span + 0.5, 0.16, 0.25, STONE);
        F.box(ctx, f, 0, (H + 0.2 + top) / 2, f.span + 0.12, top - H - 0.2, 0.06, PIER);
        if (!front) { for (const s of [-1, 1]) downpipe(ctx, F, f, s * (f.span / 2 - 1.3), H - 0.1, 0.04, DK); continue; }
        // THE STANDS: one canopy from end to end, a numbered blade over each, its timetable on the pier behind
        const D = 1.9, L = f.span - 0.5;
        hung(ctx, F, f, 0, yc, L, D, TEAL, 0.34, 0.52, 3.2);
        for (let i = 0, k = 1; i < n; i++) {
          const t = bayAt(f, n, i);
          if (2 * i === n - 1) continue;
          if (ctx.words) ctx.words(f, t, yc + 0.02, 0.62, 0.3, D + 0.082, String(k), { style: "letters", panel: 0xe9c23a, face: 0x17191c, trim: 0x17191c, letter: 0.21, maxText: 0.4 });
          k++;
          const p = t + step / 2;
          if (Math.abs(p) < f.span / 2 - 0.5 && Math.abs(p) > 1.6) { F.box(ctx, f, p, 1.5, 0.5, 0.98, 0.21, DK); F.box(ctx, f, p, 1.5, 0.42, 0.88, 0.222, tone(ctx, F, 0xe8e4d6)); }
        }
        // the clock stands up out of the parapet over the doors, the name runs under it
        const cw = Math.min(f.span - 1.4, 6.2), ct = top + 1.3;
        F.box(ctx, f, 0, (H + 0.24 + ct) / 2, cw, ct - H - 0.24, 0.3, PIER); F.box(ctx, f, 0, ct + 0.08, cw + 0.3, 0.16, 0.42, STONE);
        for (const s of [-1, 1]) F.box(ctx, f, s * (cw / 2 - 0.2), (H + 0.24 + ct) / 2, 0.4, ct - H - 0.24, 0.36, STONE);
        const nw = cw - 0.9, ny = H + 0.3 + 0.36;
        if (ctx.disc) { const q = f.out * (f.halfN + 0.24); ctx.disc(f.horiz ? 0 : q, ct - 0.68, f.horiz ? q : 0, 0.52, f.horiz, f.out, 0xf1ebda, 0x2b2622); }
        named(ctx, F, f, ny, 0.62, nw, 0.33, TEAL); ctx.__sign.awn = false;
        F.box(ctx, f, 0, ny, nw + 0.12, 0.7, 0.325, DK);
      }
      coping(ctx, F, top, 0.1, STONE);
      if (!ctx.grid && !ctx.openRoof) roof(ctx, F, H, wall);
    },
  });
})();
