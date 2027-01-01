/* ============================================================
   city/facades/estate_classic.js — two families of great house that the
   rest of the catalogue has no large version of. Drawn with estate_kit.js.

     georgian       symmetrical, an odd row of tall sashes, the middle marked.
                    spec.design "georgian"  brick, giant pilasters, a pediment
                                "federal"   clapboard, fanlight, a captain's walk
                                "italianate" deep bracketed eaves, a belvedere
                                "empire"    a slated mansard with iron cresting
     grandvictorian a gable, a turret and a porch that goes round the corner.
                    spec.design "queenanne" clapboard and fish-scale shingles
                                "shingle"   one grey coat of shingles, seaside
                                "romanesque" rock-faced stone, a great low arch
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const mk = function (spec) { const EK = CBZ.greatHouse; return EK && EK.house ? { EK: EK, P: EK.prof, sh: EK.shade, q: spec || {} } : null; };

  const CLASSIC = {
    georgian: { lay: "brick", body: 0x9a5a48, trim: 0xe4dfd2, roof: 0x5b6066, shut: 0x232b28, door: 0x1f2f3a, pitch: 0.62, eave: 0.42 },
    federal: { lay: "clap", body: 0xdfe0da, trim: 0xe9e6dc, roof: 0x5e6469, shut: 0x1f2a30, door: 0x233a52, pitch: 0.4, eave: 0.4 },
    italianate: { lay: "stucco", body: 0xcdb48c, trim: 0xe0d6c0, roof: 0x6b7072, shut: 0x3a4a3c, door: 0x4a2e22, pitch: 0.3, eave: 0.95 },
    empire: { lay: "brick", body: 0x8c4a3c, trim: 0xd9cfb8, roof: 0x6f9484, shut: null, door: 0x3a2a20, pitch: 0.2, eave: 0.5 },
  };
  CBZ.registerFacade("georgian", {
    label: "Georgian", structure: "brick", crownsRoof: true, ownDoor: true, maxStoreys: 3,
    build: function (ctx, F, spec) {
      const K = mk(spec); if (!K) return; const EK = K.EK, P = K.P, sh = K.sh, q = K.q, id = CLASSIC[q.design] ? q.design : ["georgian", "federal"][ctx.hash(0x6201) < 0.6 ? 0 : 1], B = CLASSIC[id];
      const body = q.body || B.body, tr = q.trim || B.trim, roof = q.roof || B.roof, lay = q.lay || B.lay, shut = q.shut !== undefined ? q.shut : B.shut, ital = id === "italianate", emp = id === "empire", fed = id === "federal", geo = id === "georgian", arch = ital || emp;
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: body, roof: roof, win: "sash", frame: tr, own: { lay: lay, trim: tr, rl: ital ? "seam" : "slate" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5, wide = W > 27;
      const n = Math.max(3, Math.round(W / (wide ? 3.5 : grand ? 3.6 : 3.2))) | 1, porch = q.porch || (geo ? (grand ? "aedicule" : "portico") : fed ? "portico" : "porch");
      H.set({ low: !grand, reach: { f: porch === "aedicule" ? 1.7 : 3.1, r: Math.max(0.6, B.eave + 0.2), l: Math.max(0.6, B.eave + 0.2), b: Math.max(0.6, B.eave + 0.2) }, rise: 3.5 });
      const w = 1.12, step = n > 1 ? (W - 2 * (1.3 + w / 2)) / (n - 1) : 0;
      for (let k = 0; k < st; k++) {
        const g = { w: w, sill: k ? 0.72 : 0.62, head: Math.min(FH - 0.5, k ? 2.62 : 2.78), margin: 1.3, m: { arch: arch ? 0.24 : 0 } };
        H.row("f", k, Object.assign({ n: n }, g, k ? { skip: (a) => geo && grand && Math.abs(a) < 0.5 } : {})); if (k && geo && grand) { H.win("f", k, 0, 1.15, 0.5, Math.min(FH - 0.3, 2.95), { arch: 0.57, pal: true }); for (const s of [-1, 1]) H.win("f", k, s * 1.12, 0.46, 0.5, Math.min(FH - 0.5, 2.4), { pal: true }); }
        H.row("b", k, Object.assign({ per: 3.4 }, g)); for (const f of ["l", "r"]) H.row(f, k, Object.assign({ per: 3.7 }, g));
      }
      H.tint(q.door || B.door);
      H.paint(function (S) {
        const plate = top + (ital ? 0.7 : 0.45), hw = Math.min(W, D) / 2 + SK;
        H.wall(-0.25, plate, lay, body, { rev: tr }); H.ring(-0.25, P.base(0.65, 0.08), lay === "brick" || fed ? "ashlar" : "ashlar", 0xb5aa95); for (let k = 1; k < st; k++) if (!fed) H.ring(k * FH - 0.1, P.string(0.2, 0.07), "plain", tr);
        if (fed) H.on("f", function () { for (const s of [-1, 1]) for (const c of [SK, -D - SK]) { const x0 = s > 0 ? W / 2 + SK - 0.3 : -W / 2 - SK; S.box(x0, x0 + 0.3, 0.4, plate - 0.35, c > 0 ? c : c - 0.05, c > 0 ? c + 0.05 : c, "plain", tr, c > 0 ? "k" : "f"); S.turn(s * (W / 2 + SK), c + (c > 0 ? -0.15 : 0.15), s > 0 ? -Math.PI / 2 : Math.PI / 2, function () { S.box(-0.15, 0.15, 0.4, plate - 0.35, 0, 0.05, "plain", tr, "k"); }); } }); else H.quoins(0.42, plate - 0.3, "plain", emp ? tr : tr, { len: grand ? 0.62 : 0.48 });
        H.each(function (p, S2) {
          if (p.pal) { if (p.arch) { S.surround(p, SK, 0.12, 0.06, tr, { key: true, sill: false }); S.box(-1.55, 1.55, p.y0 - 0.14, p.y0, SK - 0.02, SK + 0.12, "plain", tr); for (const x of [-1.42, -0.78, 0.78, 1.42]) S.pilaster(x, 0.14, p.y0, p.y1 - 0.57, SK - 0.01, 0.09, tr, { panel: false }); for (const s of [-1, 1]) S.box(Math.min(s * 0.66, s * 1.52), Math.max(s * 0.66, s * 1.52), p.y1 - 0.57, p.y1 - 0.35, SK - 0.02, SK + 0.13, "plain", tr); } return; }
          if (emp || ital) S.surround(p, SK, 0.13, 0.06, tr, { sill: true, key: true, hood: p.f === "f" ? (ital ? "arch" : "flat") : "flat", hoodD: 0.2 });
          else { S.surround(p, SK, 0.1, 0.045, tr, { sill: true }); if (lay === "brick") { const L = p.t0 - 0.16, R = p.t1 + 0.16; S.panel([[L + 0.1, p.y1 + 0.09], [R - 0.1, p.y1 + 0.09], [R + 0.04, p.y1 + 0.42], [L - 0.04, p.y1 + 0.42]], SK + 0.02, "plain", tr); S.panel([[(L + R) / 2 - 0.08, p.y1 + 0.08], [(L + R) / 2 + 0.08, p.y1 + 0.08], [(L + R) / 2 + 0.13, p.y1 + 0.47], [(L + R) / 2 - 0.13, p.y1 + 0.47]], SK + 0.045, "plain", sh(tr, 1.05)); } else S.sweep([[p.t0 - 0.16, SK], [p.t1 + 0.16, SK]], p.y1 + 0.12, P.cornice(0.12, 0.12), "plain", tr); }
          if (shut != null && !p.arch && !(geo && grand && p.f === "f" && Math.abs(p.t0 + p.t1) / 2 < step * 1.2)) S.shutters(p, SK, shut, { off: 0.14, w: 0.46 });
        });
        // ---- the roof
        const cor = { soffit: tr, fascia: tr, gutter: sh(tr, 0.92), hips: sh(roof, 1.2) }; let ry;
        if (!ital) H.ring(plate - 0.42, [[0, 0], [0.04, 0.02], [0.04, 0.2], [0.09, 0.24], [0.09, 0.3], [0, 0.42]], "plain", tr); else H.ring(plate - 0.7, [[0, 0], [0.05, 0], [0.05, 0.06], [0.02, 0.08], [0.02, 0.7]], "plain", tr);
        if (emp) {
          const hh = grand ? 2.9 : 2.3; ry = H.hip(plate, [[-B.eave, 0.04], [0.05, 0.3], [0.45, 1.1], [0.95, hh]], "scale", roof, Object.assign({ brackets: tr, bracketH: 0.34, bracketStep: 1.2, pair: grand, flat: 0x6b6f72 }, cor)); const x = W / 2 + SK - 0.95, c0 = -D - SK + 0.95, c1 = SK - 0.95, R = [[-x, c1], [x, c1], [x, c0], [-x, c0]]; S.sweep(R, ry - 0.1, P.cornice(0.24, 0.16), "plain", tr, { closed: true }); S.railing(R.map((p) => [p[0] - Math.sign(p[0]) * 0.12, p[1] > -D / 2 ? p[1] - 0.12 : p[1] + 0.12]), ry + 0.14, 0.55, 0x23272a, { closed: true, scroll: true });
          const dm = { w: 1.35, h: 1.55, back: 1.2, trim: tr, kind: "arch", roof: ["seam", roof], nx: 1, ny: 2 }; for (let i = 0; i < n; i++) { const a = -step * (n - 1) / 2 + i * step; if (!grand || Math.abs(a) > 2.2 || !wide && Math.abs(a) > 0.5 || i !== (n >> 1)) H.dormer(a, plate + 0.55, 0.02, dm); } for (const f of ["l", "r", "b"]) H.on(f, function () { const e = H.faces[f].span, m = Math.max(2, Math.round(e / 4)); for (let i = 0; i < m; i++) H.dormer(-e / 2 + 1.9 + (e - 3.8) * i / (m - 1), plate + 0.55, 0.02, dm); });
          if (grand) { // the pavilion in the middle, its own steeper roof
            const pw = wide ? 6 : 4.6, y2 = plate + hh + 0.6; S.box(-pw / 2, pw / 2, plate - 0.2, y2, -3.2, 0.42, lay, body, "bt"); S.box(-pw / 2, pw / 2, plate - 0.5, plate + 0.1, 0, 0.44, "plain", tr); for (const s of [-1, 1]) S.quoins(s * pw / 2, 0.42, s, 1, plate + 0.1, y2, 0.36, 0.5, 0.05, "plain", tr); for (const x of [-1, 0, 1]) { const o = { t0: x * 1.25 - 0.42, t1: x * 1.25 + 0.42, y0: plate + 0.9, y1: plate + 2.7, arch: 0.42 }; S.sash(o.t0, o.t1, o.y0, o.y1, 0.5, { deep: 0.06, arch: 0.42, frame: tr, nx: 1, ny: 2, sill: true }); S.surround(o, 0.42, 0.13, 0.09, tr, { key: true }); } const yr = S.hip(-pw / 2, pw / 2, -3.2, 0.42, y2, [[-0.4, 0.02], [0.1, 0.28], [0.5, 1.2], [0.85, 2.5]], "scale", roof, Object.assign({ brackets: tr, bracketH: 0.3, bracketStep: 0.8, pair: false }, cor)); S.railing([[-pw / 2 + 0.95, -0.55], [pw / 2 - 0.95, -0.55], [pw / 2 - 0.95, -2.25], [-pw / 2 + 0.95, -2.25]], y2 + 2.5, 0.5, 0x23272a, { closed: true, scroll: true }); H.mass(-pw / 2, pw / 2, plate, y2 + 2.4, -3.2, 0); }
        } else {
          const walk = fed || ital, brk = walk && grand ? hw * (fed ? 0.62 : 0.66) : hw, pit = B.pitch; ry = H.hip(plate, [[-B.eave, 0.04], [brk, 0.04 + (brk + B.eave) * pit]], ital ? "seam" : "slate", roof, Object.assign(ital ? { brackets: tr, bracketH: 0.62, bracketStep: grand ? 1.55 : 1.25, pair: true } : { dentils: tr }, cor));
          const cx = Math.max(0, W / 2 + SK - brk), cz = Math.max(0, D / 2 + SK - brk), R = [[-cx + 0.15, -D / 2 + cz - 0.15], [cx - 0.15, -D / 2 + cz - 0.15], [cx - 0.15, -D / 2 - cz + 0.15], [-cx + 0.15, -D / 2 - cz + 0.15]];
          if (walk && grand) { if (fed) S.balustrade(R, ry, 0.95, tr, { closed: true, bay: 2 }); H.cupola(0, -D / 2, ry + 0.1, ital ? 3.4 : 2.2, { col: ital ? body : tr, roofCol: roof, square: !ital, n: 4, h: ital ? 2.2 : 1.7, spire: ital ? 0.9 : 0.8, roofLay: "seam", nx: 2, ny: 3, sink: 0.3 }); }
          if (geo && grand) { // the pediment over the middle three bays, on giant pilasters
            // it stands on the eave: the cornice of the house comes forward for it, and the raking mouldings meet that at both corners
            const m = step + 1.15, E = SK + B.eave, c2 = E - 0.3, y0 = plate + 0.1, hw = m + 0.36, rs = hw * 0.44, oy = y0 + rs * 0.4, r0 = Math.min(0.42, rs * 0.26), yE = y0 + 0.19, yR = y0 + rs + 0.27, cy = (y) => SK - (y - plate - 0.04) / pit;
            S.box(-m, m, plate - 0.34, plate - 0.04, SK - 0.02, E - 0.06, "plain", tr, "k"); S.sweep([[-m, SK], [-m, E - 0.06], [m, E - 0.06], [m, SK]], plate - 0.12, P.cornice(0.24, 0.36), "plain", tr, { open: true });
            S.panel([[-hw, y0 - 0.01], [hw, y0 - 0.01], [0, y0 + rs + 0.03]], c2, "brick", body); S.rake([[-hw, y0], [0, y0 + rs], [hw, y0]], c2 - 0.02, [[0, 0], [0, 0.1], [0.07, 0.3], [0.13, 0.34], [0.2, 0.62], [0.26, 0.64], [0.26, 0]], "plain", tr);
            S.sash(-r0, r0, oy - r0, oy + r0, c2 + 0.04, { arch: r0, nx: 2, ny: 2, sill: false, frame: tr, room: false, deep: 0.02 }); S.rake(EK.arc(0, oy, r0, Math.PI, -Math.PI, 18).slice(0, -1), c2, P.archi(0.14, 0.1), "plain", tr, { closed: true });
            for (const s of [-1, 1]) { const v = [[s * hw, yE, c2 + 0.5], [0, yR, c2 + 0.5], [0, yR, cy(yR)], [s * hw, yE, cy(yE)]]; S.poly(s < 0 ? v : v.reverse(), "slate", roof); } S.cap([0, yR, cy(yR)], [0, yR, c2 + 0.4], 0.08, cor.hips);
            for (const x of [-m + 0.3, -step / 2 - 0.02, step / 2 + 0.02, m - 0.3]) S.pilaster(x, 0.52, x * x > step * step / 3 && Math.abs(x) < step ? 0.4 : 0.4, plate - 0.4, SK - 0.01, 0.13, tr);
          }
          if (geo || fed && !grand) { const y1 = plate + 1.35 * pit + 0.1, xs = grand ? [-step * 1.98, step * 1.98].concat(wide ? [-step * 3.4, step * 3.4] : []) : [-step * 0.9, step * 0.9]; for (const x of xs) H.dormer(x, y1, -0.9, { w: 1.25, h: 1.45, back: 2.4, trim: tr, lay: "slate", col: roof, roof: ["slate", roof], pitch: 0.55, arch: geo ? 0.22 : 0, nx: 2, ny: 4 }); }
          const ch = lay === "brick" ? body : fed ? 0x9a5a48 : body; for (const s of [-1, 1]) for (const e of grand && !ital ? [-0.25, -0.75] : [-0.5]) S.chimney(s * (W / 2 - (fed ? 2.2 : 1.0)), D * e, plate, ital || fed ? Math.max(ry + 0.6, plate + 3) : Math.max(ry - 0.5, plate + 2.4), grand ? 0.85 : 0.7, grand ? 1.7 : 1.1, ital ? "stucco" : "brick", ch, { cap: tr, pots: grand ? 4 : 2 });
        }
        // ---- the way in
        if (porch === "portico") H.portico({ w: grand ? 4.6 : 3.5, d: 2.05, n: 4, at: grand ? null : [-1.45, 1.45], y1: Math.min(FH - 0.55, 2.95), r: grand ? 0.17 : 0.14, order: fed ? "ionic" : "tuscan", col: tr, ent: 0.42, deck: 0.15, steps: "front", ped: fed && !grand ? 0.32 : 0, roof: ["seam", roof], balus: grand });
        else if (porch === "porch") { const pw = grand ? (wide ? 13 : 9) : Math.min(W - 1.6, 6.4); H.portico({ w: pw, d: 2.5, n: Math.round(pw / 2.6) + 1 | 1 ? Math.round(pw / 2.6 / 2) * 2 : 4, y1: Math.min(FH - 0.55, 2.95), r: 0.15, order: "corinthian", col: tr, ent: 0.45, deck: 0.15, steps: "front", rail: emp ? 0x23272a : null, balus: ital, antae: true }); }
        else H.steps(-2, 2, SK, -0.05, 0.12, "slab", 0xc9bfaa, {});
        if (porch !== "aedicule") H.lamp(0, 2.62, 1.2, 0.08);
      });
      H.doorcase(porch === "aedicule" ? { kind: "aedicule", col: tr, columns: true, order: "ionic", pw: 0.42, ped: q.ped || "broken", fan: 0.5, ent: 0.36, side: false, lamps: true } : fed ? { kind: "plain", col: tr, side: true, fan: 0.42, w: 0.16 } : { kind: "plain", col: tr, side: false, transom: 0.36, w: 0.2 });
    },
  });

  const VIC = {
    queenanne: { lay: "clap", body: 0x7c9298, up: "scale", upCol: 0x8c5a4a, trim: 0xe6dfcc, roof: 0x5e6064, accent: 0x5b2f2a, base: 0x9a8f80, door: 0x5a2a22 },
    shingle: { lay: "shingle", body: 0x9b9486, up: "shingle", upCol: 0x8b8476, trim: 0xe4e2d8, roof: 0x6c675f, accent: 0x36505a, base: 0x9a9588, door: 0x2c4a56 },
    romanesque: { lay: "ashlar", body: 0xa0604a, up: "scale", upCol: 0x8a4a3a, trim: 0xb87a60, roof: 0x5a5f64, accent: 0x3d4a44, base: 0x8a5040, door: 0x3a2418 },
  };
  CBZ.registerFacade("grandvictorian", {
    label: "Grand Victorian", structure: "timber", crownsRoof: true, ownDoor: true, maxStoreys: 3,
    build: function (ctx, F, spec) {
      const K = mk(spec); if (!K) return; const EK = K.EK, P = K.P, sh = K.sh, q = K.q, id = VIC[q.design] ? q.design : "queenanne", B = Object.assign({}, VIC[id], q), rom = id === "romanesque", shi = id === "shingle", qa = id === "queenanne", tr = B.trim, ac = B.accent;
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: B.body, roof: B.roof, win: "sash", frame: rom ? 0x3a2f28 : tr, own: { lay: B.lay, trim: tr, rl: shi ? "shingle" : "slate", kind: "gable", gable: [B.up, B.upCol] } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5, one = st < 2, side = q.towerSide || (ctx.hash(0x6301) < 0.5 ? -1 : 1);
      const r = grand ? 2.2 : 1.45, ta = side * (W / 2 - r * 0.45), tc = -r * 0.1, gw = grand ? Math.min(7, W * 0.29) : Math.min(4.4, W * 0.37), ga = -side * (W / 2 - gw / 2 - (grand ? 0.5 : 0.1)), gd = grand ? 1.1 : 0.7, d = grand ? 2.7 : 1.9;
      H.set({ low: !grand, reach: { f: d + 1.2, r: r + 1.06, l: r + 1.06, b: 0.8 }, rise: 5 });
      const out = (a) => Math.abs(a - ga) < gw / 2 + 0.55 || Math.abs(a - ta) < r + 0.65;
      for (let k = 0; k < st; k++) {
        const g = { w: 1.05, sill: k ? 0.7 : 0.55, head: Math.min(FH - 0.5, 2.75), margin: 1.25, m: { arch: rom ? (k === st - 1 ? 0.52 : 0) : 0 } };
        H.row("f", k, Object.assign({ per: 2.7 }, g, { odd: true, skip: out })); H.win("f", k, ga, Math.min(2.4, gw - 1.4), 0.6, 2.7, { hid: true }); H.row("b", k, Object.assign({ per: 3.3 }, g));
        for (const f of ["l", "r"]) { const mine = (f === "r") === side > 0; H.row(f, k, Object.assign({ per: 3.7 }, g, { skip: (a) => mine && (f === "r" ? a < -D / 2 + r + 1.2 : a > D / 2 - r - 1.2) })); }
      }
      H.tint(q.door || B.door);
      H.paint(function (S) {
        const plate = top + 0.3, belt = one ? top : FH * (st - 1) - 0.05, stone = rom ? sh(B.body, 1.1) : 0xb0a595;
        H.wall(-0.25, belt, B.lay, B.body, { rev: tr }); H.wall(belt, plate, one || rom ? B.lay : qa && st > 2 ? B.up : B.lay, one || !(qa && st > 2) ? B.body : B.upCol, { rev: tr });
        H.ring(-0.25, P.base(0.7, 0.09), rom ? "rubble" : "rubble", B.base); if (!shi) for (let k = 1; k < st; k++) H.ring(k * FH - 0.14, P.string(0.26, 0.07), "plain", tr); H.ring(plate - 0.34, P.cornice(0.3, 0.16), "plain", tr);
        if (qa) H.on("f", function () { for (const s of [-1, 1]) for (const c of [SK, -D - SK]) { const x0 = s > 0 ? W / 2 + SK - 0.18 : -W / 2 - SK; S.box(x0, x0 + 0.18, 0.45, plate - 0.3, c > 0 ? c : c - 0.04, c > 0 ? c + 0.04 : c, "plain", tr, c > 0 ? "k" : "f"); } });
        H.each(function (p) { if (p.hid && p.f === "f") return; if (rom) S.surround(p, SK, 0.24, 0.05, sh(B.body, 1.14), { sill: true, key: false, hood: p.arch ? null : "flat", consoles: false, frieze: 0.02, hoodD: 0.08 }); else S.surround(p, SK, 0.13, 0.05, tr, { sill: true, hood: qa ? "flat" : null, consoles: false, frieze: 0.08, hoodD: 0.14 }); });
        // ---- the roofs: a steep hip, the front gable, a cross gable on the free side
        const hw = Math.min(W, D) / 2 + SK, pit = shi ? 0.78 : 0.92, brk = grand ? hw * 0.74 : hw * 0.86, cor = { soffit: rom ? 0x5a4a3c : tr, fascia: rom ? 0x5a4a3c : tr, hips: sh(B.roof, 1.18), gutter: null }, ry = H.hip(plate, [[-0.5, 0.0], [0.1, 0.34], [brk, 0.34 + (brk - 0.1) * pit]], shi ? "shingle" : "slate", B.roof, cor);
        if (qa || rom) { const x = W / 2 + SK - brk, z = D / 2 + SK - brk; S.railing([[-x, -D / 2 + z], [x, -D / 2 + z], [x, -D / 2 - z], [-x, -D / 2 - z]], ry, 0.42, 0x25282b, { closed: true, scroll: true }); }
        const rise = gw / 2 * 1.12, gl = B.up, gc = B.upCol, R = { over: 0.42, verge: 0.42, trim: rom ? sh(B.body, 1.12) : tr, soffit: cor.soffit, caps: sh(B.roof, 1.18), board: 0.26, kick: shi ? 0.25 : 0 }, slay = shi ? "shingle" : "slate";
        const arm = function (a, w, dd, y1, bay, face) {
          const wl = gw - 1.5; H.gableBay({ a: a, w: w, d: dd, y1: y1, rise: w / 2 * 1.12, back: Math.min(hw * 0.95, 6), lay: B.lay, col: B.body, rev: tr, frame: rom ? 0x3a2f28 : tr, roof: [slay, B.roof], gLay: gl, gCol: gc, trim: R.trim, soffit: R.soffit, caps: R.caps, kick: R.kick, over: R.over, verge: R.verge, board: R.board, solid: true,
            wins: Array.from({ length: st }, (_, k) => k === 0 && bay ? null : [a, Math.min(2.2, w - 1.5), k * FH + 0.65, k * FH + 2.7, { nx: 3, ny: 2, arch: rom && k === st - 1 ? 0.7 : 0 }]).filter(Boolean), dress: function (h, S2, c) { S.surround(h, c, rom ? 0.24 : 0.14, 0.05, rom ? sh(B.body, 1.14) : tr, { sill: true, hood: qa ? "flat" : null, consoles: false, hoodD: 0.14 }); } });
          const y2 = y1 + w / 2 * 1.12 * 0.34, o = { t0: a - 0.6, t1: a + 0.6, y0: y1 + 0.42, y1: y1 + 1.85, arch: 0.55 }; if (w > 3.6) { S.sash(o.t0, o.t1, o.y0, o.y1, dd + 0.06, { deep: 0.05, arch: o.arch, frame: tr, nx: 2, ny: 3, sill: true }); S.surround(o, dd + 0.0, 0.14, 0.09, R.trim, { key: rom }); } if (qa && !S.low) { const t = y1 + w / 2 * 1.12; S.panel([[a - 0.9, t - 1.0], [a + 0.9, t - 1.0], [a, t - 0.02]], dd + 0.12, "plain", ac); for (let i = -4; i <= 4; i++) S.beam([a, t - 0.98, dd + 0.13], [a + Math.sin(i / 4 * 1.05) * 0.8, t - 0.98 + Math.cos(i / 4 * 1.05) * 0.62, dd + 0.13], 0.03, 0.035, "plain", tr); S.box(a - w / 2 - 0.05, a + w / 2 + 0.05, y1 - 0.14, y1 + 0.12, dd, dd + 0.1, "plain", tr, "k"); }
          if (bay) H.bay(EK.plan.canted(a, Math.min(w - 0.7, 3.6), dd + 0.95, 0.95).map((p) => p), { lay: B.lay, col: B.body, trim: rom ? sh(B.body, 1.12) : tr, frame: tr, sill: 0.62, head: 2.7, roof: "hip", roofLay: "seam", roofCol: B.roof, roofH: 0.6, y1: Math.min(FH - 0.45, 2.95), panel: qa, baseLay: "rubble", baseCol: B.base, nx: 1, ny: 2 });
        };
        arm(ga, gw, gd, plate, !rom, "f"); H.on(side > 0 ? "l" : "r", function () { if (grand) H.gableBay({ a: (side > 0 ? -1 : 1) * D * 0.08, w: Math.min(D * 0.4, 6), d: 0.06, y0: plate - 0.05, y1: plate, rise: Math.min(D * 0.4, 6) / 2 * 1.1, back: 5, lay: B.up, col: B.upCol, roof: [slay, B.roof], trim: R.trim, soffit: R.soffit, caps: R.caps, over: 0.35, verge: 0.35, board: 0.24, solid: false }); }); if (grand) H.on("b", function () { for (const x of W > 27 ? [-W * 0.28, W * 0.28] : [0]) H.gableBay({ a: x, w: 6, d: 0.06, y0: plate - 0.05, y1: plate, rise: 3.3, back: 5, lay: B.up, col: B.upCol, roof: [slay, B.roof], trim: R.trim, soffit: R.soffit, caps: R.caps, over: 0.35, verge: 0.35, board: 0.24, solid: false }); });
        if (grand) for (const x of W > 27 ? [-0.02 * side, 0.21 * side].map((v) => v * W) : [side * W * 0.1]) H.dormer(x, plate + 1.0, -1.1, { w: 1.7, h: 1.5, back: 2.4, trim: tr, lay: B.up, col: B.upCol, gLay: B.up, gCol: B.upCol, roof: [slay, B.roof], pitch: 0.75, nx: 3, ny: 2 });
        // ---- the turret
        const y1 = one ? plate + 0.9 : plate + (grand ? 1.3 : 0.7), N = S.low || EK.lite ? 10 : 16, dir = Math.round(N * 0.25); H.turret(ta, tc, r, y1, { n: N, lay: rom ? "ashlar" : B.lay, col: B.body, trim: rom ? sh(B.body, 1.12) : tr, frame: rom ? 0x3a2f28 : tr, baseLay: "rubble", baseCol: B.base, bands: Array.from({ length: st - 1 }, (_, k) => (k + 1) * FH - 0.12).concat([plate - 0.35]), roofH: r * (rom ? 2.1 : shi ? 1.5 : 2.3), roofLay: shi ? "shingle" : "slate", roofCol: B.roof, over: 0.42, kick: shi ? 0.5 : 0.2, brackets: qa ? tr : null, finial: 0x2a2c2e, finialH: 1.1,
          wins: function (i, l) { const o = []; if (i % 2) return o; const wd = Math.min(0.85, l * (N > 12 ? 1.0 : 0.62)) - (N > 12 ? 0.14 : 0); for (let k = 0; k < st; k++) o.push([k * FH + 0.75, k * FH + 2.65, wd, rom ? wd / 2 : 0]); if (!one && grand) o.push([plate + 0.1, plate + 0.75, wd, 0]); return o; }, nx: 1, ny: 2 });
        // ---- the porch: from the gable round the turret, or one great arch
        const x0 = ga + side * gw / 2, e = side * (W / 2 + r * 0.55 + 1.35), y2 = Math.min(FH - 0.35, 3.05);
        if (rom) {
          const w = grand ? 6.4 : 3.6, n = grand ? 3 : 1; H.arcade(-w / 2, w / 2, 0.14, y2 + 0.4, d - 0.7, d, n, { pier: grand ? 0.55 : 0.8, spring: 1.35, rise: grand ? null : 1.05, lay: "ashlar", col: B.body, cap: sh(B.body, 1.12), columns: grand ? 0.2 : 0, order: "corinthian", archiW: 0.34 }); for (const s of [-1, 1]) { S.box(s < 0 ? -w / 2 : w / 2 - 0.6, s < 0 ? -w / 2 + 0.6 : w / 2, -0.25, y2 + 0.4, 0, d - 0.69, "ashlar", B.body, "bt"); H.solid(s < 0 ? -w / 2 : w / 2 - 0.6, s < 0 ? -w / 2 + 0.6 : w / 2, 0, y2, 0, d - 0.7); }
          S.box(-w / 2, w / 2, -0.25, 0.14, 0, d + 0.02, "flags", 0xb09a84, "bk"); H.plat(-w / 2, w / 2, 0, d, 0.14); H.steps(-1.7, 1.7, d + 0.02, -0.05, 0.14, "slab", 0xb09a84, {}); S.box(-w / 2, w / 2, y2 + 0.4, y2 + 0.5, 0, d, "seam", 0x6b6f72, "b"); S.sweep([[-w / 2, 0], [-w / 2, d], [w / 2, d], [w / 2, 0]], y2 + 0.3, P.cornice(0.24, 0.16), "plain", sh(B.body, 1.12), { open: true }); S.balustrade([[-w / 2 + 0.2, 0.1], [-w / 2 + 0.2, d - 0.2], [w / 2 - 0.2, d - 0.2], [w / 2 - 0.2, 0.1]], y2 + 0.52, 0.8, sh(B.body, 1.12), { ends: false, bay: 2.4 }); H.lamp(0, 2.6, 1.2, 0.09, y2 + 0.43);
        } else {
          const zb = -Math.min(D * 0.42, 6.5), A = side > 0 ? [[x0 + 0.05, d], [e, d], [e, zb]] : [[e, zb], [e, d], [x0 - 0.05, d]], I = side > 0 ? [[x0 + 0.05, 0], [W / 2, 0], [W / 2, zb]] : [[-W / 2, zb], [-W / 2, 0], [x0 - 0.05, 0]], li = side > 0 ? 0 : 1, l0 = Math.abs(A[li][0] - A[li + 1][0]), m = side > 0 ? -A[0][0] : -A[1][0];
          H.veranda(A, I, { d: d, y1: y2, post: { kind: qa ? "turned" : "square", w: qa ? 0.15 : 0.24 }, step: 2.35, rail: qa ? "turned" : "square", frieze: qa ? "spindle" : null, trim: tr, gaps: [[li, m - 1.2, m + 1.2]], floor: 0x9a9484, ceil: 0xb9cfd0, roof: { lay: shi ? "shingle" : "seam", col: B.roof, rise: 0.6, caps: sh(B.roof, 1.15) }, plats: [[Math.min(x0, e), Math.max(x0, e), 0, d], [Math.min(side * W / 2, e), Math.max(side * W / 2, e), zb, 0]], deck: 0.15 });
          H.steps(-1.3, 1.3, d + 0.03, -0.05, 0.14, "boards", 0x9a9484, {}); H.lamp(0, 2.6, d * 0.5, 0.08, y2 + 0.1);
          if (qa && grand) { const y3 = y2 + 0.42; H.on("f", function () { S.gable(-1.6, 1.6, 0.6, d + 0.36, y3, 0.9, "slate", B.roof, { over: 0.12, verge: 0.12, trim: tr, wallLay: "scale", wallCol: B.upCol, wallC: 0.001, board: 0.16, vergeB: null }); }); }
        }
        const cy = ry + (grand ? 1.5 : 1.1); S.chimney(-side * W * 0.2, -D * 0.62, plate, cy, 0.8, 1.3, rom ? "ashlar" : "brick", rom ? B.body : 0x9a5240, { cap: rom ? sh(B.body, 1.1) : 0xc0a890, pots: 3 }); if (grand) S.chimney(side * W * 0.24, -D * 0.7, plate, cy, 0.8, 1.1, rom ? "ashlar" : "brick", rom ? B.body : 0x9a5240, { cap: rom ? sh(B.body, 1.1) : 0xc0a890, pots: 2 });
      });
      H.doorcase({ kind: "plain", col: rom ? sh(B.body, 1.12) : tr, side: grand && !rom, transom: 0.34, w: 0.16 });
    },
  });
})();
