/* ============================================================
   city/facades/spanish.js — "Spanish Colonial Revival" (California and
   Florida, 1915-1935).

     • thick white stucco under low clay-tile roofs at several heights,
       rafter tails showing, hardly any eave on the gables
     • an arcade, a round stair tower under a cone of tile, one great
       arched window, a timber balcony, iron grilles, a carved stone door
     • asymmetry: spec.towerSide says which way round
   Drawn with city/facades/estate_kit.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const STUCCO = [0xe4dcc8, 0xe0d4ba, 0xe6d8c2, 0xdcccb0], TILE = [0x7e3d25, 0x88472c, 0x733622], WOOD = 0x4e3524, IRON = 0x1e1f22;

  CBZ.registerFacade("spanish", {
    label: "Spanish Colonial",
    structure: "adobe",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 3,
    build: function (ctx, F, spec) {
      const EK = CBZ.greatHouse; if (!EK || !EK.house) return;
      spec = spec || {};
      const pk = (s, L) => L[Math.min(L.length - 1, (ctx.hash(s) * L.length) | 0)], P = EK.prof, sh = EK.shade;
      const body = spec.stucco || spec.body || pk(0x9a01, STUCCO), tile = spec.roof || pk(0x9a02, TILE), stone = spec.stone || 0xd3c4a4;
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: body, roof: tile, win: "industrial", frame: WOOD, own: { lay: "stucco", trim: stone, rl: "tile", kind: "gable" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5, one = st === 1;
      const side = spec.towerSide || (ctx.hash(0x9a03) < 0.5 ? -1 : 1), plate = top + 0.22, tails = { tails: WOOD, soffit: 0x7a5a3e, fascia: WOOD, trim: body, caps: tile, capLay: "tile", capR: 0.12 };
      // the wing (a gable to the street) on one side, the tower on the other, the arcade between them
      const ww = grand ? W * 0.31 : Math.min(W / 2 - 1.5, 4.6), wa = -side * (W / 2 - ww / 2), wd = grand ? 2.6 : 1.3, wing = ww > 2.6, tr = 2.0, tw = grand && !one && spec.tower !== false, ta = side * (W / 2 - 1.5), tc = 0.95;
      const a0 = wing ? (wa < 0 ? wa + ww / 2 : -W / 2 + (tw ? 0 : 0.4)) : -W / 2 + 0.4, a1 = wing ? (wa > 0 ? wa - ww / 2 : W / 2 - (tw ? 0 : 0.4)) : W / 2 - 0.4, L0 = tw && side < 0 ? ta + tr * 0.86 : a0, L1 = tw && side > 0 ? ta - tr * 0.86 : a1, ld = grand ? 2.5 : 1.9;
      H.set({ low: !grand, reach: { f: Math.max(wing ? wd + (one ? 0.6 : 1.4) : 0, ld + 0.8, tw ? tc + tr + 0.5 : 0), r: 0.95, l: 0.95, b: 0.95 }, rise: 3 });
      const out = (a, k) => wing && Math.abs(a - wa) < ww / 2 + 0.6 || tw && Math.abs(a - ta) < tr + 0.6;
      for (let k = 0; k < st; k++) {
        const q = { w: k ? 1.0 : 1.2, sill: k ? 0.75 : 0.42, head: Math.min(FH - 0.45, k ? 2.45 : 2.6), margin: 1.4, m: { arch: k ? 0 : 0.55, clear: 0.35 } };
        H.row("f", k, Object.assign({ per: 2.7 }, q, { skip: out, a0: -W / 2 + 0.9, a1: W / 2 - 0.9 })); H.row("b", k, Object.assign({ per: 3.3 }, q)); H.row("l", k, Object.assign({ per: 3.8 }, q)); H.row("r", k, Object.assign({ per: 3.8 }, q));
        if (wing) H.win("f", k, wa, Math.min(ww - 1.2, 2.6), k ? 0.7 : 0.4, Math.min(FH - 0.4, 2.75), { hid: true });
      }
      H.tint(spec.door || 0x56381f, 0x2a1c12);
      H.paint(function (S) {
        const deep = { sill: true };
        H.wall(-0.25, plate, "stucco", body, { rev: sh(body, 0.94) }); if (!S.low) H.ring(-0.25, [[0.05, 0], [0.05, 0.55], [0, 0.6]], "stucco", spec.dado || sh(body, 0.8));
        H.each(function (p) {
          if (p.hid && p.f === "f") return; const w = p.t1 - p.t0;
          if (p.k === 0 && (p.f !== "f" || !grand)) { // a turned timber or iron grille standing off the wall
            const n = Math.round(w / 0.16), y1 = p.y1 + 0.02, y0 = p.y0 - 0.1, c = SK + 0.16; S.box(p.t0 - 0.12, p.t1 + 0.12, y0 - 0.1, y0, SK - 0.02, c + 0.04, "plain", stone, "k"); if (!S.low || p.f === "f") { for (let i = 0; i <= n; i++) { const a = p.t0 - 0.05 + (w + 0.1) * i / n, u = (a - (p.t0 + p.t1) / 2) / (w / 2 + 0.06), t = p.arch ? y1 - p.arch + p.arch * Math.sqrt(Math.max(0, 1 - u * u)) : y1; S.box(a - 0.009, a + 0.009, y0, t, c - 0.018, c, "plain", IRON, "bt"); } for (const y of [y0 + 0.06, (y0 + y1) / 2, y1 - (p.arch || 0.06)]) { S.box(p.t0 - 0.06, p.t1 + 0.06, y - 0.012, y + 0.012, c - 0.02, c + 0.004, "plain", IRON); for (const s of [p.t0 - 0.05, p.t1 + 0.05]) S.box(s - 0.01, s + 0.01, y - 0.01, y + 0.01, SK, c, "plain", IRON, "kf"); } }
          } else S.surround(p, SK, 0.1, 0.03, p.arch ? stone : sh(body, 1.03), { sill: true });
          if (p.k && p.f === "f") { for (let i = 1; i < 2; i++) S.box((p.t0 + p.t1) / 2 - 0.022, (p.t0 + p.t1) / 2 + 0.022, p.y0, p.y1, 0, 0.035, "wood", WOOD, "kbt", { rot: true }); for (let i = 1; i < 4; i++) { const y = p.y0 + (p.y1 - p.y0) * i / 4; S.box(p.t0, p.t1, y - 0.016, y + 0.016, 0, 0.03, "wood", WOOD, "klr"); } }
          if (p.k && !S.low) S.shutters(p, SK, spec.shut || 0x3e5a55, { off: 0.06, w: 0.46 });
        });
        // the main range
        const rs = (D / 2) * 0.46, ry = H.gable("a", plate, rs, "tile", tile, Object.assign({ over: 0.6, verge: 0.12, wallLay: "stucco", wallCol: body, wallC: 0.001, gutter: null, bargeProf: [[-0.1, 0], [-0.1, 0.04], [0.16, 0.04], [0.16, -0.02]] }, tails));
        for (const f of ["l", "r"]) H.on(f, function () { for (const i of [-1, 0, 1]) S.rake(EK.arc(i * 0.36, plate + rs * 0.55 + (i ? 0 : 0.3), 0.13, Math.PI, -Math.PI, 8).slice(0, -1), SK - 0.05, [[-0.13, 0.052], [-0.13, 0.054], [0, 0.07], [0, 0.0]], "plain", tile, { closed: true }); });
        // the wing: one great arched window, a timber balcony over it
        if (wing) {
          const hw = Math.min(ww - 1.3, 2.7) / 2, x0 = wa - ww / 2, x1 = wa + ww / 2, big = { t0: wa - hw, t1: wa + hw, y0: 0.35, y1: Math.min(FH - 0.25, 3.05), arch: Math.min(hw, 1.1) }, up = !one ? [{ t0: wa - 0.62, t1: wa + 0.62, y0: FH + 0.16, y1: FH + 2.35 }].concat(ww > 9 ? [-1, 1].map((s) => ({ t0: wa + s * ww * 0.33 - 0.5, t1: wa + s * ww * 0.33 + 0.5, y0: FH + 0.75, y1: FH + 2.45 })) : []) : [], grs = ww / 2 * 0.5, fl = ww > 9 ? [-1, 1].map((s) => wa + s * ww * 0.33) : [], fw = fl.map((a) => ({ t0: a - 0.6, t1: a + 0.6, y0: 0.42, y1: Math.min(FH - 0.45, 2.6), arch: 0.55 })), wp = plate + (grand && !one ? 0.35 : 0);
          S.wall(x0, x1, -0.25, wp, [big].concat(up, fw), wd, "stucco", body, { rev: 0.34, revCol: sh(body, 0.94) }); for (const e of [0, 1]) { const x = e ? x1 : x0; S.box(e ? x - 0.02 : x, e ? x : x + 0.02, -0.25, wp, 0, wd - 0.001, "stucco", body, "tbk" + (e ? "l" : "r")); }
          S.sash(big.t0, big.t1, big.y0, big.y1, wd, { deep: 0.3, arch: big.arch, frame: WOOD, nx: 5, ny: 5, sill: false }); S.box(big.t0 - 0.16, big.t1 + 0.16, big.y0 - 0.12, big.y0, wd - 0.3, wd + 0.12, "plain", stone); S.rake([[big.t0 - 0.02, big.y0]].concat(EK.arc(wa, big.y1 - big.arch, hw + 0.02, Math.PI, 0, 16, big.arch), [[big.t1 + 0.02, big.y0]]), wd, P.archi(0.24, 0.07), "plain", stone);
          for (const u of fw) { S.sash(u.t0, u.t1, u.y0, u.y1, wd, { deep: 0.3, arch: u.arch, frame: WOOD, nx: 2, ny: 4, sill: false }); S.surround(u, wd, 0.1, 0.03, stone, { sill: true }); }
          for (const u of up) { S.sash(u.t0, u.t1, u.y0, u.y1, wd, { deep: 0.3, frame: WOOD, nx: 2, ny: 4, sill: false }); S.shutters(u, wd, spec.shut || 0x3e5a55, { off: 0.04, w: 0.5 }); }
          if (up.length) { const bw = Math.min(ww / 2 - 0.35, 1.9), d = 1.0, y = FH + 0.1; S.box(wa - bw, wa + bw, y - 0.12, y, wd, wd + d, "boards", WOOD, "k"); for (let i = 0; i < 4; i++) S.beam([wa - bw + 0.15 + (2 * bw - 0.3) * i / 3, y - 0.2, wd - 0.1], [wa - bw + 0.15 + (2 * bw - 0.3) * i / 3, y - 0.2, wd + d + 0.08], 0.13, 0.16, "wood", WOOD); const pth = [[wa - bw + 0.05, wd], [wa - bw + 0.05, wd + d - 0.05], [wa + bw - 0.05, wd + d - 0.05], [wa + bw - 0.05, wd]]; S.railing(pth, y, 0.95, WOOD, { bar: 0.035, step: 0.13 }); for (const s of [-1, 1]) { S.box(wa + s * (bw - 0.06) - 0.05, wa + s * (bw - 0.06) + 0.05, y, y + 2.35, wd + d - 0.11, wd + d - 0.01, "wood", WOOD, "bt", { rot: true }); S.beam([wa + s * (bw - 0.06), y + 1.9, wd + d - 0.06], [wa + s * (bw - 0.5), y + 2.33, wd + d - 0.06], 0.06, 0.08, "wood", WOOD); } S.box(wa - bw, wa + bw, y + 2.35, y + 2.47, wd + d - 0.12, wd + d, "wood", WOOD); S.shed(wa - bw, wa + bw, wd, wd + d + 0.25, y + 2.42, y + 2.82, "tile", tile, { trim: WOOD, tails: S.low ? null : WOOD, rake: 0.1 }); }
          S.gable(x0, x1, -D * 0.5, wd, wp, grs, "tile", tile, Object.assign({ vergeB: null, over: 0.4, verge: 0.12, wallLay: "stucco", wallCol: body, wallC: 0.001, board: 0.2, bargeProf: [[-0.1, 0], [-0.1, 0.04], [0.16, 0.04], [0.16, -0.02]] }, tails, { tails: S.low ? null : WOOD }));
          H.solid(x0, x1, -0.2, wp, 0, wd); const oy = wp + grs * 0.3; for (const i of [-1, 0, 1]) S.panel(EK.arc(wa + i * 0.3, oy + (i ? 0 : 0.24), 0.11, 0, 6.2832 * 11 / 12, 11), wd + 0.012, "plain", 0x3a2a20);
        }
        // the arcade, tiled over (a terrace over it where the house has an upstairs and room)
        const y1 = Math.min(FH - 0.35, 2.86), pr = 0.46, near = Math.min(-L0, L1) - pr / 2, half = Math.max(0, Math.round(near / 2.15 - 0.5)), pt = near / (half + 0.5), far = Math.floor((Math.max(-L0, L1) - pr / 2) / pt - 0.5 + 0.02), nl = -L0 < L1 ? half : far, nr = -L0 < L1 ? far : half;      // (an arch on the door, the rest by the same pitch either way)
        if (L1 - L0 > 2.2) {
          const x0 = grand ? -(nl + 0.5) * pt - pr / 2 : Math.max(L0, -1.9), x1 = grand ? (nr + 0.5) * pt + pr / 2 : Math.min(L1, 1.9), nn = grand ? nl + nr + 1 : 1; H.arcade(x0, x1, 0.12, y1, ld - 0.42, ld, nn, { pier: 0.46, spring: 1.82, rise: grand ? null : 0.7, lay: "stucco", col: body, cap: stone, archi: false, columns: grand ? 0.16 : 0 });
          for (const s of [0, 1]) { const x = s ? x1 : x0; if (Math.abs(x) < W / 2 - 0.5 && wing && (s ? wa > 0 : wa < 0) || tw && (s ? side > 0 : side < 0)) continue; S.turn(x, (ld - 0.42) / 2, s ? -Math.PI / 2 : Math.PI / 2, function () { const h = (ld - 0.42) / 2; H.arcade(-h, h, 0.12, y1, -0.4, 0, 1, { pier: 0.42, spring: 1.82, rise: 0.6, lay: "stucco", col: body, cap: stone, archi: false }); }); }
          S.box(x0, x1, -0.25, 0.12, 0, ld + 0.03, "flags", 0xb5795a, "bk"); H.plat(x0, x1, 0, ld + 0.03, 0.12); S.shed(x0, x1, SK, ld + 0.35, y1 + 0.02, y1 + 0.02 + (ld + 0.3) * 0.26, "tile", tile, { trim: WOOD, tails: WOOD, rake: 0.05 }); const m = Math.round((x1 - x0) / 1.1); for (let i = 1; i < m; i++) { const a = x0 + (x1 - x0) * i / m; S.box(a - 0.08, a + 0.08, y1 - 0.22, y1 - 0.02, 0, ld - 0.42, "wood", WOOD, "fk"); }
        }
        // the round tower
        if (tw) {
          const y2 = top + 1.5, N = S.low ? 12 : 20; H.turret(ta, tc, tr, y2, { n: N, lay: "stucco", col: body, trim: stone, frame: WOOD, baseH: 0.55, baseCol: spec.dado || sh(body, 0.8), roofH: 1.9, roofLay: "tile", roofCol: tile, over: 0.42, kick: 0.05, brackets: WOOD, finial: IRON, finialH: 1.1,
            wins: function (i) { const f = Math.round(N * 0.25), j = ((i - 0) % N + N) % N, F0 = N - f; const o = []; const dirs = [F0, F0 + (side > 0 ? 3 : -3)]; const at = dirs.indexOf(j); if (at === 0) o.push([1.2, 2.6, 0.42, 0.2], [FH + 0.9, FH + 2.3, 0.42, 0.2]); else if (at === 1) o.push([2.2, 3.4, 0.42, 0.2], [FH + 1.9, FH + 3.1, 0.42, 0.2]); if (o.length === 0 && Math.abs(j - F0) <= 5 || j === F0 || at === 1) o.push([top + 0.42, top + 1.05, 0.4, 0.2]); return o; }, nx: 1, ny: 3 });
        }
        for (const s of grand ? [-0.28, 0.2] : [0.25 * side]) { const cx = s * W, cc = -D * 0.62; S.chimney(cx, cc, plate, ry + 0.55, 1.0, 0.66, "stucco", body, { cap: body, pots: 0, band: false }); for (const e of [-0.36, 0, 0.36]) S.box(cx + e - 0.09, cx + e + 0.09, ry + 0.5, ry + 0.9, cc - 0.28, cc + 0.28, "stucco", body, "bt"); S.turn(cx, cc, 0, function () { S.gable(-0.58, 0.58, -0.4, 0.4, ry + 0.88, 0.3, "tile", tile, { over: 0.08, verge: 0.1, vergeB: 0.1, trim: tile, soffit: tile, board: 0.06, thick: 0.05 }); }); }
        H.lamp(0, 2.35, ld * 0.45, 0.08, FH - 0.05); if (grand) S.ivy(L0 + 0.1, L0 + 1.8, 0.1, y1 + 0.3, ld + 0.01, 0xb0386a, [], 11);
      });
      H.doorcase({ kind: "stone", col: stone, rise: grand ? 0.62 : 0.4, tymp: WOOD, lay: "plain" });
    },
  });
})();
