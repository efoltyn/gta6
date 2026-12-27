/* ============================================================
   city/facades/executive.js — "Executive": the houses a government lives in.

     mansion    the head of state's: white painted sandstone, a colossal
                Ionic order, a pedimented portico of four columns on the
                carriage front, a bow of six with a balcony on the garden
                front, a balustrade round the whole roof, tall stacks
     wing       its office wing: the same stone and cornice, two storeys,
                giant pilasters, a one-storey porch
     governor   red brick and white stone, a temple front of six, a cupola

   The windows stand on the axes of the civic bay (buildings_civic.js
   civicBays): the rooms inside (interior_programs.js) end their walls on the
   piers between. Drawn with city/facades/estate_kit.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const T = {
    mansion: { wall: 0xe9e5da, lay: "slab", trim: 0xf0ece2, roof: 0x484d54, door: 0x2b2620, ent: 1.66, front: "wide", bow: 6.1, stacks: 4, walk: 5.2, pil: 1.05 },
    wing: { wall: 0xe9e5da, lay: "slab", trim: 0xf0ece2, roof: 0x484d54, door: 0x2b2620, ent: 1.12, porch: true, stacks: 2, walk: 3.6, pil: 0.7 },
    governor: { wall: 0xa9604a, lay: "brick", trim: 0xeae5d8, roof: 0x43484d, door: 0x24352b, ent: 1.2, six: true, stacks: 4, walk: 2.6, pil: 0.8, cupola: 0x6f9d8c, quoins: true },
  };

  // where the windows of a face stand: one on every bay, and a wide middle where the door or the bow has the axis
  function axes(span, mid) {
    const B = CBZ.civicBays ? CBZ.civicBays(span) : { nBay: Math.max(1, Math.round(span / 4.4)), cell: span * 0.85 / Math.max(1, Math.round(span / 4.4)) }, at = [];
    for (let i = 0; i < B.nBay; i++) at.push((i - (B.nBay - 1) / 2) * B.cell);
    if (B.nBay % 2 || !mid) return { at: at, cell: B.cell };
    const out = at.filter((a) => Math.abs(a) > B.cell);
    return { at: out.concat(mid === "bow" ? [-B.cell * 0.65, 0, B.cell * 0.65] : [0]).sort((a, b) => a - b), cell: B.cell };
  }
  // a carved shield in a wreath with a palm to either side, on the plane c
  function arms(S, EK, a, b, c, r, col) {
    const dk = EK.shade(col, 0.86), lt = EK.shade(col, 1.03);
    S.panel(EK.arc(a, b, r * 0.72, 0, 6.2832 * 15 / 16, 15), c + 0.02, "plain", dk);
    S.rake(EK.arc(a, b, r * 0.72, Math.PI, -Math.PI, 20).slice(0, -1), c, [[0, 0], [0, 0.10], [r * 0.10, 0.16], [r * 0.2, 0.10], [r * 0.2, 0]], "plain", lt, { closed: true });
    const w = r * 0.36, sh = [[a - w, b + r * 0.42], [a - w, b - r * 0.02], [a - w * 0.62, b - r * 0.34], [a, b - r * 0.52], [a + w * 0.62, b - r * 0.34], [a + w, b - r * 0.02], [a + w, b + r * 0.42]].reverse();
    S.panel(sh, c + 0.13, "plain", lt); for (let i = 0; i < sh.length; i++) { const p = sh[i], q = sh[(i + 1) % sh.length]; S.poly([[p[0], p[1], c + 0.13], [p[0], p[1], c + 0.02], [q[0], q[1], c + 0.02], [q[0], q[1], c + 0.13]], "plain", dk); }
    S.box(a - w, a + w, b + r * 0.14, b + r * 0.22, c + 0.13, c + 0.17, "plain", dk, "k"); for (const i of [-1, 0, 1]) S.box(a + i * w * 0.56 - w * 0.09, a + i * w * 0.56 + w * 0.09, b - r * 0.3, b + r * 0.14, c + 0.13, c + 0.15, "plain", dk, "kt");
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
      const x = a + s * r * (1.02 + i * 0.27), y = b - r * (0.28 + 0.05 * i) + r * 0.05 * i * i * 0.35, l = r * (0.42 - i * 0.03);
      for (const u of [-1, 1]) { const t = u * 0.75, dx = s * Math.cos(t) * l, dy = Math.sin(t) * l, nx = -dy * 0.22, ny = dx * 0.22, P = [[x, y, c + 0.03], [x + dx * 0.55 + nx, y + dy * 0.55 + ny, c + 0.05], [x + dx, y + dy, c + 0.03], [x + dx * 0.55 - nx, y + dy * 0.55 - ny, c + 0.05]], M = [x + dx * 0.55, y + dy * 0.55, c + 0.11]; if ((dx * ny - dy * nx) > 0) P.reverse(); for (let k = 0; k < 4; k++) S.poly([P[k], P[(k + 1) % 4], M], "plain", k < 2 ? lt : col); }
    }
  }

  CBZ.registerFacade("executive", {
    label: "Executive",
    structure: "masonry",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 4,
    build: function (ctx, F, spec) {
      const EK = CBZ.greatHouse; if (!EK || !EK.house) return;
      spec = spec || {};
      const id = T[spec.design] ? spec.design : "mansion", q = Object.assign({}, T[id], spec), P = EK.prof, white = q.trim, stone = q.wall, brick = q.lay === "brick";
      const H = EK.house(ctx, { wall: stone, roof: q.roof, win: "sash", frame: 0xf2efe6, own: { lay: q.lay, trim: white, rl: "slate" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK;
      const eh = q.ent, y1 = top + 0.06 - eh, plate = top + 0.06, foot = spec.deck != null ? spec.deck : 0.14, wide = q.front === "wide";
      const fx = axes(W, wide ? "door" : null), bx = axes(W, q.bow ? "bow" : null), sx = axes(D), col1 = fx.cell * (wide ? 0.75 : 0.5), colT = wide ? [-fx.cell * 2, -col1, col1, fx.cell * 2] : q.six ? [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((i) => i * fx.cell) : [];
      const pd = spec.depth || 7.8, r = Math.min(0.64, (y1 - foot) / 17.6);
      H.set({ reach: { f: q.porch ? 2.4 : pd + 0.5, r: 0.8, l: 0.8, b: q.bow ? q.bow + 1.6 : 0.8 }, rise: 4 });

      // ---- its windows: the state floor's tall, the family's a little less, the attic's short under the cornice
      const w = brick ? 1.4 : 1.56;
      for (let k = 0; k < st; k++) {
        const last = k === st - 1 && st > 2, g = { w: w, sill: last ? 0.78 : k ? 0.62 : 0.5, head: Math.min(last ? 2.52 : k ? 3.12 : FH - 1.3, k === st - 1 ? y1 - k * FH - 0.24 : 9) };
        H.row("f", k, Object.assign({}, g, { at: fx.at, m: { bay: 1 } }));
        H.row("b", k, Object.assign({}, g, { at: bx.at }));
        for (const f of ["l", "r"]) H.row(f, k, Object.assign({}, g, { at: sx.at }));
      }
      for (const p of H.ops) if (p.k === 1 && Math.abs(p.t0 + p.t1) < 0.2 && (p.f === "b" && q.bow || p.f === "f" && wide)) p.y0 = FH + 0.3;       // (a balcony's door: the bow's, and the speaking one city/president_public.js hangs in the portico)
      H.tint(q.door);
      if (ctx.publishOrder) {
        const horiz = ctx.doorSide < 2, out = fx.at.filter((a) => a > fx.cell * 2), h2 = out.slice(1).map((a, i) => (a + out[i]) / 2);      // (cloth hangs on the piers past the portico)
        ctx.publishOrder({ face: ctx.doorSide, horiz: horiz, out: ctx.doorSide === 0 || ctx.doorSide === 2 ? -1 : 1, halfN: (horiz ? ctx.d : ctx.w) / 2, span: W, cols: colT.length ? [colT[0], colT[colT.length - 1]] : [], R: r, colN: (horiz ? ctx.d : ctx.w) / 2 + pd - r * 1.5, colStep: fx.cell,
          deck: foot, orderH: y1 - foot, entY: y1, archUnder: y1, corniceTop: plate, doorGap: H.doorW + 1.2, doorHead: H.doorH, base: { out: SK + 0.12 }, lights: [[0, 2.7, D / 2 + 1.2, 7]].concat(colT.length ? [[0, Math.min(y1 - 3.2, FH * 1.75) + 0.45, D / 2 + pd * 0.66, 11]] : []), hang: h2.map((a) => -a).reverse().concat(h2) });
      }

      H.doorcase({ kind: "aedicule", col: white, side: true, sideW: 0.5, fan: FH > 4.3 ? 0.72 : 0.5, w: 0.2, pw: 0.4, ent: 0.3, lamps: true, ped: q.porch ? null : "flat" });
      H.paint(function (S) {
        const ash = brick ? "ashlar" : q.lay;
        H.wall(-0.25, plate - 0.02, q.lay, stone, { rev: brick ? white : EK.shade(stone, 0.96) });
        H.ring(-0.25, P.base(0.98, 0.10), "ashlar", EK.shade(white, 0.9));
        H.ring(FH - 0.28, [[0, 0], [0.06, 0.03], [0.06, 0.20], [0.12, 0.24], [0.12, 0.32], [0, 0.37]], "plain", white);
        // ---- the entablature: architrave of two faces, frieze, dentils, a deep cornice, and the balustrade on it
        H.ring(y1, [[0, 0], [0.07, 0], [0.07, eh * 0.13], [0.10, eh * 0.14], [0.10, eh * 0.27], [0.15, eh * 0.30], [0.15, eh * 0.33], [0.05, eh * 0.35], [0.05, eh * 0.62]], "plain", white);
        H.ring(y1 + eh * 0.62, P.cornice(eh * 0.38, eh * 0.42), "plain", white);
        const E = [[-W / 2 - SK, SK], [W / 2 + SK, SK], [W / 2 + SK, -D - SK], [-W / 2 - SK, -D - SK]];
        S.dentils(E, y1 + eh * 0.62 + 0.02, 0.12, white, true);
        const m = 0.02, B = [[-W / 2 + m, -m], [W / 2 - m, -m], [W / 2 - m, -D + m], [-W / 2 + m, -D + m]], pedW = colT.length ? Math.abs(colT[0]) + r * 1.1 + eh * 0.45 : 0, gap = pedW + 0.05;
        if (pedW) S.balustrade([[gap, -m], [W / 2 - m, -m], [W / 2 - m, -D + m], [-W / 2 + m, -D + m], [-W / 2 + m, -m], [-gap, -m]], plate, 1.0, white, { bay: fx.cell, pier: 0.46 }); else S.balustrade(B, plate, 1.0, white, { closed: true, bay: fx.cell, pier: 0.46 });
        H.fence(B.concat([B[0]]), top, top + 1.1, 0.3);
        // the lead walk behind it
        const k = q.walk, I = [-W / 2 + k, W / 2 - k, -D + k, -k]; for (const z of [[-W / 2, W / 2, -k, 0], [-W / 2, W / 2, -D, -D + k], [-W / 2, I[0], -D + k, -k], [I[1], W / 2, -D + k, -k]]) S.poly([[z[0], top + 0.02, z[3]], [z[1], top + 0.02, z[3]], [z[1], top + 0.02, z[2]], [z[0], top + 0.02, z[2]]], "seam", 0x80868a);
        // the attic it leans on, and a slate hip to a flat
        const run = Math.min(Math.min(W, D) / 2 - k - 1.6, 7.5), a0 = 0.85, rs = run * 0.42, ry = top + a0 + rs, x0 = k + run;
        H.hip(top, [[k + SK, 0], [k + SK, a0], [k + SK - 0.3, a0 + 0.04], [k + SK - 0.3, a0 + 0.16], [x0 + SK, a0 + 0.16 + rs]], "slate", q.roof, { lays: [ash, "plain", "plain"], cols: [EK.shade(stone, 0.94), white, white], hips: EK.shade(q.roof, 1.2), eave: false, flat: 0x787e82, mass: false });
        for (let i = 0; i < 4; i++) { const e = k + run * i / 4 + (i ? run * 0.06 : 0); H.mass(-W / 2 + e, W / 2 - e, top - 0.1, top + a0 + 0.16 + rs * (i + 0.35) / 4, -D + e, -e); }
        const cy = ry + 0.16;
        for (const s of [-1, 1]) for (const t of q.stacks > 2 ? [-1, 1] : [0]) {
          const x = s * (W / 2 - k - run * (t ? 0.62 : 0.8)), c = -D / 2 + t * (D / 2 - k - run * 0.62), cw = D > W ? 0.95 : 2.3, cd = D > W ? 2.3 : 0.95;
          S.chimney(x, c, top + a0, cy + 1.7, cw, cd, brick ? "brick" : ash, brick ? stone : EK.shade(stone, 0.97), { cap: white, pots: 0 });
          for (let i = 0; i < 4; i++) { const e = (i - 1.5) * 0.52; S.lathe(x + (D > W ? 0 : e), c + (D > W ? e : 0), cy + 1.7, [[0.15, 0], [0.11, 0.09], [0.11, 0.48], [0.15, 0.55], [0.1, 0.55], [0.09, 0.4]], 7, "plain", 0xb06a48); }
          H.mass(x - cw / 2, x + cw / 2, top, cy + 1.7, c - cd / 2, c + cd / 2);
        }
        if (q.cupola) { H.cupola(0, -D / 2, cy, 4.2, { col: white, roofCol: q.cupola, h: 3.0, sink: 0.5, finialH: 1.6 }); }
        else if (id === "mansion") { S.lathe(0, -D / 2, cy, [[0.42, 0], [0.42, 0.3], [0.2, 0.42], [0.1, 0.5]], 10, "plain", white); if (ctx.flag) { const p = S.world(0, cy + 0.4, -D / 2); ctx.flag(p[0], p[1], p[2], 8.5); } }

        // ---- the windows
        H.each(function (p) {
          const a = (p.t0 + p.t1) / 2, i = Math.round(Math.abs(a) / fx.cell), last = p.k === st - 1 && st > 2, near = q.porch && p.f === "f" && !p.k && Math.abs(a) < 4;
          S.surround(p, SK, 0.17, 0.07, white, { sill: last ? true : "corbel", hood: near || last ? null : p.k ? "flat" : i & 1 ? "arch" : "gable", consoles: !p.k, frieze: 0.13, hoodD: p.k ? 0.22 : 0.32, key: brick && last });
          if (p.k === 0 && p.y0 > 0.4 && !near) S.box(p.t0, p.t1, p.y0 - 0.34, p.y0 - 0.14, SK, SK + 0.035, "plain", white, "k");
        });

        // ---- giant pilasters: the corners, and either side of what stands on the axis
        const PL = (f, a, wd) => H.on(f, () => S.pilaster(a, wd || q.pil, foot - 0.02, y1, SK, 0.16, white));
        for (const f of ["f", "b", "l", "r"]) { const e = H.faces[f].span / 2 + SK - q.pil / 2 - 0.02; if (!q.quoins) for (const s of [-1, 1]) PL(f, s * e); }
        if (q.quoins) H.quoins(0.75, y1, "ashlar", white, { h: 0.38, len: 0.62, proj: 0.05 });
        for (const f of ["l", "r"]) for (const s of [-1, 1]) PL(f, s * sx.cell * (sx.at.length % 2 ? 1.5 : 1), q.pil * 0.86);
        if (!q.bow) for (const s of [-1, 1]) PL("b", s * bx.cell * (bx.at.length % 2 ? 1.5 : 1), q.pil * 0.86);

        // ---- the carriage front
        if (colT.length) {
          const pw = colT[colT.length - 1] - colT[0] + r * 3;
          H.portico({ w: pw, at: colT, d: pd, y1: y1, ent: eh, order: "ionic", r: r, col: white, ped: 0.30, back: q.walk + run * 0.5, roof: ["slate", q.roof, EK.shade(q.roof, 1.2)], deck: foot, bare: true, steps: null, sides: 2, flutes: brick, dentils: true, ceil: "plain" });
          arms(S, EK, 0, plate + pw * 0.068, pd - r * 0.4 - 0.02, pw * 0.068, white);
          const lc = pd * 0.66, ly = Math.min(y1 - 3.2, FH * 1.75), dk = 0x1d1d1f;                                         // the great lantern
          S.rod([0, ly + 1.3, lc], [0, y1 + 0.14, lc], 0.025, 5, "plain", dk); S.lantern(0, ly, lc, 1, dk); H.lamp(0, ly + 0.45, lc, 0.13);
        }
        if (q.porch) H.portico({ w: 7.4, n: 4, d: 2.0, y1: 3.3, ent: 0.62, order: "ionic", r: 0.2, col: white, balus: true, deck: foot, steps: null, floor: ["slab", 0xcfc9bb] });

        // clipped box along the flanks, between the house and its walk
        for (const f of ["l", "r"]) H.on(f, () => { const e = H.faces[f].span / 2 - 1.2; for (const s of [-1, 1]) { const a = s < 0 ? -e : 0.9, b = s < 0 ? -0.9 : e; S.hedge(a, b, 0.24, 0.72, 0, 0.62, 0x3f5a30); H.solid(a, b, 0, 0.6, 0.2, 0.72); } });

        // ---- the garden front's bow: six columns on a half round, the cornice carried over them, a balcony within
        if (q.bow) H.on("b", function () {
          const R = q.bow, n = 6, base = 0.24, A = (rr, m) => EK.arc(0, 0, rr, Math.PI, 0, m || 24), hold = (rr, y0, y2, c0) => { const m = 18; for (let i = 0; i < m; i++) { const p = [Math.cos(i / m * Math.PI) * rr, Math.sin(i / m * Math.PI) * rr], g = [Math.cos((i + 1) / m * Math.PI) * rr, Math.sin((i + 1) / m * Math.PI) * rr]; H.solid(Math.min(p[0], g[0]) - 0.05, Math.max(p[0], g[0]) + 0.05, y0, y2, Math.min(p[1], g[1]) - 0.05, Math.max(p[1], g[1]) + 0.05); } };
          // slabs that cover every point more than k inside the rim and never stand out past it
          const plats = (rr, t, k) => { const q = rr - k, m = Math.ceil(q / k); for (let j = 0; j < m; j++) { const c0 = j * q / m, x = Math.sqrt(q * q - c0 * c0); H.plat(-x, x, c0, (j + 1) * q / m, t); } };
          const disc = (rr, y, lay, c, down) => S.floor(A(rr, 24), y, lay, c, down ? { down: true } : null);
          // the stylobate, one step up from the terrace
          disc(R + 1.25, base, "flags", 0xcfc7b4); S.sweep(A(R + 1.25), 0, [[-0.02, 0], [0, 0], [0, base - 0.05], [0.03, base - 0.05], [0.03, base]], "plain", EK.shade(white, 0.92), { open: true }); plats(R + 1.25, base, 0.35);
          for (let i = 0; i < n; i++) { const th = (i + 0.5) / n * Math.PI, a = R * Math.cos(th), c = R * Math.sin(th); S.turn(a, c, th - Math.PI / 2, () => S.column(0, 0, base, y1 - base, r * 0.94, white, { order: "ionic", flutes: false })); H.solid(a - r, a + r, base, y1, c - r, c + r); }
          const o = R + r * 1.0, i0 = R - r * 1.0;
          S.sweep(A(o, 28), y1, [[-0.05, 0], [0, 0], [0, eh * 0.13], [0.03, eh * 0.14], [0.03, eh * 0.27], [0.08, eh * 0.30], [0.08, eh * 0.33], [-0.02, eh * 0.35], [-0.02, eh * 0.62]], "plain", white, { open: true }); S.dentils(A(o - 0.02, 28), y1 + eh * 0.62 + 0.02, 0.07, white); S.sweep(A(o - 0.02, 28), y1 + eh * 0.62, P.cornice(eh * 0.38, eh * 0.42), "plain", white, { open: true });
          { const p = A(o, 28), g = A(i0, 28); for (let i = 0; i + 1 < p.length; i++) { S.poly([[p[i][0], y1, p[i][1]], [g[i][0], y1, g[i][1]], [g[i + 1][0], y1, g[i + 1][1]], [p[i + 1][0], y1, p[i + 1][1]]], "plain", EK.shade(white, 0.9)); S.poly([[g[i][0], y1, g[i][1]], [g[i][0], y1 + 0.5, g[i][1]], [g[i + 1][0], y1 + 0.5, g[i + 1][1]], [g[i + 1][0], y1, g[i + 1][1]]], "plain", white); } }
          disc(i0 + 0.05, y1 + 0.46, "plain", EK.shade(white, 0.88), true); disc(o + 0.3, plate + 0.02, "seam", 0x80868a);
          S.balustrade(A(o - 0.1, 12), plate, 1.0, white, { bay: 9, pier: 0.4 }); hold(o - 0.1, top, top + 1.1); plats(o, top + 0.06, 0.5);
          // the balcony on the family floor: a stone deck on its brackets, an iron rail
          const br = i0 - 0.3, by = FH + 0.15; disc(br, by, "slab", 0xd3ccbd); disc(br, by - 0.26, "plain", EK.shade(white, 0.86), true); S.sweep(A(br), by - 0.26, [[-0.02, 0], [0, 0.02], [0, 0.12], [0.06, 0.16], [0.06, 0.26], [-0.04, 0.262]], "plain", white, { open: true });
          S.railing(A(br - 0.12, 18), by, 1.0, 0x24272a, { scroll: true }); hold(br - 0.12, by, by + 1.0); plats(br, by, 0.5);
          for (let i = 1; i < 6; i++) { const t = i / 6 * Math.PI; S.turn(0, 0, t - Math.PI / 2, () => S.box(-0.09, 0.09, by - 0.5, by - 0.26, SK, br - 0.1, "plain", white, "kt")); }
        });
      });
    },
  });
})();
