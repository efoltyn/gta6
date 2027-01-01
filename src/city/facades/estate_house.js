/* ============================================================
   city/facades/estate_house.js — COMPOSING A GREAT HOUSE (CBZ.greatHouse.house).

   estate_kit.js knows how to cut a moulding; this knows what a house is made
   of. A facade grammar (city/facades/*.js) opens one:

     const H = CBZ.greatHouse.house(ctx, { wall: hex, roof: hex, reach: {f, r, b, l} });
     H.row("f", 0, { n: 5, w: 1.1, ... });     // its windows, said outright
     H.paint(function (S) { ... });            // everything else, drawn once the host has settled the holes

   THE FRAME. a runs to the right of somebody looking at the front door, b up,
   c out toward them; the front wall is c = 0, the back wall c = -D. H.on("r")
   is the same looking at the right-hand wall, "b" the back, "l" the left.

   A host that only measures or tints (facadeReach, cityShellSkin) has no
   ctx.fine: it gets plain boxes of the same reach and colour.
============================================================ */
(function () {
  "use strict";
  const C = window.CBZ, EK = C && C.greatHouse;
  if (!EK) return;
  const P = EK.prof, sh = EK.shade, KEYS = ["f", "r", "b", "l"];
  const LAMP = 0xffd9a0;

  EK.house = function (ctx, o) {
    o = o || {};
    const fine = ctx.fine || null, ds = ctx.doorSide, horiz = ds < 2, nx = ds === 2 ? -1 : ds === 3 ? 1 : 0, nz = ds === 0 ? -1 : ds === 1 ? 1 : 0;
    const W = horiz ? ctx.w : ctx.d, D = horiz ? ctx.d : ctx.w, FH = ctx.FH, st = ctx.storeys, top = ctx.rTop, SK = o.skin != null ? o.skin : 0.08;
    const S = EK.sheet({ ground: 0 }), faces = {};
    S.low = S.low || !!o.low;
    // its colours and stuffs, for the garage and the garden built after it (city/facades/house_parts.js palAt)
    let floors = null;                       // (and what of it lies on the ground before a wall: the garden's walk, its beds and its carport keep off it)
    if (o.own && C.HOUSE_PARTS && C.FACADE_F) try { const B = C.HOUSE_PARTS.begin(ctx, C.FACADE_F); floors = B.floors; B.publish({ body: o.wall, trim: o.own.trim, roof: o.roof, flat: !!o.own.flat, own: o.own }); } catch (e) { /* a host with no faces to give */ }
    const H = { ctx: ctx, S: S, W: W, D: D, FH: FH, st: st, top: top, SK: SK, faces: faces, ops: [], live: !!fine, hash: ctx.hash, crown: [], col: o.wall };
    // ---- the four walls
    (function () {
      let x = nx, z = nz;
      for (const k of KEYS) {
        const half = (x ? ctx.w : ctx.d) / 2, tx = z, tz = -x;
        faces[k] = { key: k, nx: x, nz: z, tx: tx, tz: tz, half: half, span: x ? ctx.d : ctx.w, s: z < 0 ? 0 : z > 0 ? 1 : x < 0 ? 2 : 3, sg: tx + tz };
        const q = x; x = z; z = -q;                                  // the next wall to the right
      }
    })();
    H.set = function (q) { Object.assign(o, q); if (q.low != null) S.low = S.low || q.low; return o; };             // { reach, rise } once the design knows its size
    H.on = function (k, fn) { const f = faces[k]; return S.at(f.nx * f.half, 0, f.nz * f.half, f.tx, f.tz, f.nx, f.nz, fn); };
    H.pick = function (salt, list) { return list[Math.min(list.length - 1, (ctx.hash(salt) * list.length) | 0)]; };
    H.rnd = function (salt, a, b) { return a + (b - a) * ctx.hash(salt); };
    const DW = (ctx.doorW || 1.6) / 2, DH = ctx.doorH || 2.25;
    H.doorW = DW * 2; H.doorH = DH;

    /* ---- THE WINDOWS. op: { f, k, t0, t1, y0, y1 (metres above the ground), arch, style, ... whatever the design hangs on it } */
    /* o.keep { f: [a...], b: [a...], side: [metres in from the front] }: where the rooms' walls will meet this one. A window that would
       stand across such a place moves off it */
    const KP = { f: [], r: [], b: [], l: [] }; if (o.keep) { for (const f of ["f", "b"]) KP[f] = o.keep[f] || []; for (const d of o.keep.side || []) { KP.r.push(d - D / 2); KP.l.push(D / 2 - d); } }
    const clear = function (f, a, w) { const e = w / 2 + 0.16, hit = (x) => KP[f].some((p) => Math.abs(p - x) < e - 1e-4), T = [a]; if (!hit(a)) return a; for (const p of KP[f]) T.push(p - e, p + e); T.sort((p, q) => Math.abs(p - a) - Math.abs(q - a)); for (const x of T) if (!hit(x)) return x; return a; };
    H.win = function (f, k, a, w, sill, head, m) {
      a = clear(f, a, w); const F = faces[f], y0 = Math.max(k * FH + sill, k * FH + 0.3), y1 = Math.min(k * FH + head, (k + 1) * FH - 0.3), e = F.span / 2 - (F.nx ? 0.75 : 0.35);
      const op = Object.assign({ f: f, k: k, t0: Math.max(-e, a - w / 2), t1: Math.min(e, a + w / 2), y0: y0, y1: y1, style: o.win || "house" }, m);
      if (op.t1 - op.t0 < 0.5 || y1 - y0 < 0.5) return null;
      if (f === "f" && k === 0 && op.t0 < DW + (op.clear != null ? op.clear : 0.75) && op.t1 > -DW - (op.clear != null ? op.clear : 0.75)) return null;
      if (o.keep && H.ops.some((p) => p.f === f && p.k === k && p.t0 < op.t1 + 0.15 && p.t1 > op.t0 - 0.15)) return null;      // (two pushed onto one place)
      H.ops.push(op); return op;
    };
    // n of them (or one every `per` metres), evenly between the margins; odd: one on the axis; at: the exact places
    H.row = function (f, k, q) {
      const F = faces[f], m = q.margin != null ? q.margin : 1.1, a0 = q.a0 != null ? q.a0 : -F.span / 2 + m, a1 = q.a1 != null ? q.a1 : F.span / 2 - m, out = [];
      let at = q.at;
      if (!at) { let n = q.n || Math.max(1, Math.round((a1 - a0) / (q.per || 2.6))); if (q.odd && !(n & 1)) n--; at = []; for (let i = 0; i < n; i++) at.push(n === 1 ? (a0 + a1) / 2 : a0 + q.w / 2 + (a1 - a0 - q.w) * i / (n - 1)); }
      for (const a of at) { if (q.skip && q.skip(a, k)) continue; const p = H.win(f, k, a, q.w, q.sill != null ? q.sill : 0.8, q.head != null ? q.head : 2.6, q.m); if (p) out.push(p); }
      return out;
    };
    H.holes = function (f) { return H.ops.filter(function (p) { return p.f === f && !p.gone; }); };

    // ---- WALLS of the shell, y0..y1, all round or the faces named
    H.wall = function (y0, y1, lay, col, q) {
      q = q || {}; const c = q.c != null ? q.c : SK;
      for (const k of q.faces || KEYS) H.on(k, function () { const F = faces[k], e = F.span / 2 + (q.a0 == null ? c : 0); S.wall(q.a0 != null ? q.a0 : -e, q.a1 != null ? q.a1 : e, y0, y1, H.holes(k), c, lay, col, { rev: c, revCol: q.rev, revLay: q.revLay }); });
      return H;
    };
    /* a moulding round the house at height y, standing on the plane c: broken where a hole crosses it (prof's own height) */
    H.ring = function (y, prof, lay, col, q) {
      q = q || {}; const c = q.c != null ? q.c : SK, h = prof.reduce((m, p) => Math.max(m, p[1]), 0), run = [], w = W / 2 + c, lens = [W + 2 * c, D + 2 * c, W + 2 * c, D + 2 * c], tot = lens[0] * 2 + lens[1] * 2, cut = [];
      const at = function (s) { s = ((s % tot) + tot) % tot; if (s <= lens[0]) return [-w + s, c]; s -= lens[0]; if (s <= lens[1]) return [w, c - s]; s -= lens[1]; if (s <= lens[2]) return [w - s, -D - c]; s -= lens[2]; return [-w, -D - c + s]; };
      let base = 0;
      KEYS.forEach(function (k, i) {
        const F = faces[k]; if (q.faces && !q.faces.includes(k)) cut.push([base, base + lens[i]]);
        for (const p of H.holes(k)) if (p.y0 < y + h - 0.01 && p.y1 > y + 0.01) { const e = q.clear || 0; cut.push([base + F.span / 2 + c + p.t0 - e, base + F.span / 2 + c + p.t1 + e]); }
        for (const g of q.gaps || []) if (g[0] === k) cut.push([base + F.span / 2 + c + g[1], base + F.span / 2 + c + g[2]]);
        base += lens[i];
      });
      const corners = [0, lens[0], lens[0] + lens[1], lens[0] + lens[1] + lens[2]], sw = function (path, cl) { S.sweep(path, y, prof, lay, col, { closed: cl }); };
      H.on("f", function () {
        if (!cut.length) return sw(corners.map(at), true);
        cut.sort((p, r) => p[0] - r[0]); const M = [cut[0].slice()]; for (const v of cut) { const l = M[M.length - 1]; if (v[0] <= l[1] + 0.02) l[1] = Math.max(l[1], v[1]); else M.push(v.slice()); }
        for (let i = 0; i < M.length; i++) {
          const s0 = M[i][1], s1 = i + 1 < M.length ? M[i + 1][0] : M[0][0] + tot; if (s1 - s0 < 0.05) continue;
          const path = [at(s0)]; for (const add of [0, tot]) for (const s of corners) if (s + add > s0 + 0.01 && s + add < s1 - 0.01) path.push(at(s + add)); path.push(at(s1 - 1e-4)); sw(path, false);
        }
      });
      return H;
    };
    H.quoins = function (y0, y1, lay, col, q) { q = q || {}; const p = q.proj || 0.05, c = SK; H.on("f", function () { for (const s of [-1, 1]) { S.quoins(s * (W / 2 + c), c, s, 1, y0, y1, q.h || 0.36, q.len || 0.6, p, lay, col); S.quoins(s * (W / 2 + c), -D - c, s, -1, y0, y1, q.h || 0.36, q.len || 0.6, p, lay, col); } }); return H; };
    // every window of the shell, dressed: fn(op, S) in its face's frame
    H.each = function (fn, f) { for (const k of KEYS) if (!f || f.includes(k)) H.on(k, function () { for (const p of H.holes(k)) if (!p.door) fn(p, S); }); return H; };

    /* OAK FRAMING on a wall of the frame of the moment: a0..a1, y0..y1 on the plane c, round the holes hs. q: col, step (studs), braces, rail [y...],
       gable: the roof's rise over a0..a1, for studs that run up into it */
    H.timber = function (a0, a1, y0, y1, c, hs, q) {
      const col = q.col, w = q.w || 0.17, pr = q.proud || 0.035, g = q.gable || 0, am = (a0 + a1) / 2, hw = (a1 - a0) / 2, put = function (x0, x1, b0, b1) { for (const r of EK.around(x0, x1, b0, b1, hs)) if (r[1] - r[0] > 0.03 && r[3] - r[2] > 0.03) S.box(r[0], r[1], r[2], r[3], c, c + pr, "wood", col, "k", { rot: x1 - x0 < b1 - b0 }); };
      // (a rail in a gable is as long as the gable is wide at the rail's own top)
      const rail = function (b0, b1) { const e = g && b1 > y1 ? hw * (1 - (b1 - y1) / g) - 0.03 : hw; if (e > 0.1) put(am - e, am + e, b0, b1); };
      rail(y0, y0 + w * 1.2); if (!g) rail(y1 - w * 1.1, y1); for (const r of q.rail || []) rail(r - w / 2, r + w / 2);
      const n = Math.max(1, Math.round((a1 - a0) / (q.step || 0.75))), hi = (x) => g ? y1 + g * (1 - Math.abs(x - am) / hw) - w * 0.6 : y1 - w * 1.1;
      for (let i = 0; i <= n; i++) { const x = a0 + w / 2 + (a1 - a0 - w) * i / n; if (hi(x) - y0 > w * 2) put(x - w * 0.42, x + w * 0.42, y0 + w * 1.2, hi(x)); }
      for (const h of hs) if (h.y0 > y0 && h.y0 < y1 && h.t1 > a0 && h.t0 < a1) { put(h.t0 - w, h.t0, Math.max(y0, h.y0 - 0.12), Math.min(y1, h.y1 + 0.14)); put(h.t1, h.t1 + w, Math.max(y0, h.y0 - 0.12), Math.min(y1, h.y1 + 0.14)); put(h.t0 - w, h.t1 + w, h.y1, h.y1 + 0.14); put(h.t0 - w, h.t1 + w, h.y0 - 0.13, h.y0); }
      if (q.brace !== false) for (const s of [-1, 1]) { const x = s < 0 ? a0 + w : a1 - w, L = Math.min(1.3, (y1 - y0) * 0.5), t = [Math.min(x, x - s * L), Math.max(x, x - s * L)]; if (!hs.some((h) => h.t1 > t[0] - 0.1 && h.t0 < t[1] + 0.1 && h.y0 < y0 + L + 0.2 && h.y1 > y0)) S.beam([x, y0 + L + w, c + pr / 2 - 0.004], [x - s * L, y0 + w, c + pr / 2 - 0.004], pr, w * 0.85, "wood", col, { side: [0, 0, 1] }); }
    };
    // stone mullions and a transom in an opening whose glass stands behind the plane c
    H.mullions = function (h, c, col, q) { q = q || {}; const n = Math.max(1, Math.round((h.t1 - h.t0) / (q.light || 0.62))), w = q.w || 0.1, b = c - (q.d || 0.16), ty = h.y0 + (h.y1 - h.y0) * 0.66; for (let i = 1; i < n; i++) { const a = h.t0 + (h.t1 - h.t0) * i / n; S.box(a - w / 2, a + w / 2, h.y0, h.y1, b, c - 0.02, "plain", col, "kbt"); } if (h.y1 - h.y0 > 1.5 && q.transom !== false) S.box(h.t0, h.t1, ty - w / 2, ty + w / 2, b, c - 0.024, "plain", col, "klr"); };

    // ---- WHAT IS SOLID, in the frame of the moment
    const span = function (a0, a1, c0, c1) { const p = S.world(a0, 0, c0), q = S.world(a1, 0, c1); return [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[2], q[2]), Math.max(p[2], q[2])]; };
    H.solid = function (a0, a1, b0, b1, c0, c1, so) { if (!ctx.solid) return null; const r = span(a0, a1, c0, c1), y = S.f.y; return ctx.solid((r[0] + r[1]) / 2, y + (b0 + b1) / 2, (r[2] + r[3]) / 2, r[1] - r[0], b1 - b0, r[3] - r[2], so); };
    H.plat = function (a0, a1, c0, c1, t) {
      if (!ctx.plat) return; const r = span(a0, a1, c0, c1), top = S.f.y + t; ctx.plat(r[0], r[1], r[2], r[3], top);
      if (!floors || !(top > 0.1 && top < 0.6)) return;
      for (const k of KEYS) { const F = faces[k], o1 = F.nx ? Math.max(r[0] * F.nx, r[1] * F.nx) - F.half : Math.max(r[2] * F.nz, r[3] * F.nz) - F.half, o0 = F.nx ? Math.min(r[0] * F.nx, r[1] * F.nx) - F.half : Math.min(r[2] * F.nz, r[3] * F.nz) - F.half; if (o1 > 0.3 && o0 > -0.6) floors.push({ s: F.s, t0: F.nx ? r[2] : r[0], t1: F.nx ? r[3] : r[1], o: o1 }); }
    };
    // a rail or a balustrade along a plan path (each leg along a or c): solid from y0 to y1, w thick
    H.fence = function (path, y0, y1, w) { const e = (w || 0.1) / 2; for (let i = 0; i + 1 < path.length; i++) { const p = path[i], q = path[i + 1]; H.solid(Math.min(p[0], q[0]) - e, Math.max(p[0], q[0]) + e, y0, y1, Math.min(p[1], q[1]) - e, Math.max(p[1], q[1]) + e); } };
    // mass on the roof: the host makes it solid and keeps its plant off it
    H.mass = function (a0, a1, b0, b1, c0, c1) { const r = span(a0, a1, c0, c1); if (ctx.crown && r[1] > r[0] && r[3] > r[2]) ctx.crown.boxes.push([r[0], r[1], b0, b1, r[2], r[3]]); };
    H.steps = function (a0, a1, c0, y0, y1, lay, col, q) {
      const T = S.steps(a0, a1, c0, y0, y1, lay, col, q);
      for (const t of T) H.plat(t[0], t[1], t[2], t[3], t[4]);
      if (T.cheeks) for (const t of T.cheeks) H.solid(t[0], t[1], y0, t[4], t[2], t[3]);
      return T;
    };
    // (on a rod from the ceiling, `to`: the globe hung in the air of the porch)
    H.lamp = function (a, b, c, r, to) { if (ctx.lamp && !EK.lite) { const p = S.world(a, b, c); ctx.lamp(p[0], p[1], p[2], r || 0.055, LAMP); S.rod([a, b, c], [a, to || b + 0.8, c], 0.014, 5, "plain", 0x2b2c2e); } };

    // ---- ROOFS of the main house (rect: other than its own walls), standing on the plate y
    const RECT = [-W / 2 - SK, W / 2 + SK, -D - SK, SK];
    // the great roof as an arm of the house meets it (estate_kit.js gable): the same from every face it slopes to
    let great = null; const big = function (on, p) { if (!great) great = { on: on, p: p, wall: SK - 0.03, face: SK }; };
    S.cutAt = function () { const f = S.f; if (great) for (const k of great.on) { const F = faces[k]; if (Math.abs(f.nx - F.nx) + Math.abs(f.nz - F.nz) < 1e-6 && Math.abs(f.x * f.nx + f.z * f.nz - F.half) < 1e-6) return great; } return null; };
    H.hip = function (y, steps, lay, col, q) {
      q = q || {}; const r = q.rect || RECT; S.hip(r[0], r[1], r[2], r[3], y, steps, lay, col, q);
      if (!q.rect) { const m = Math.min(r[1] - r[0], r[3] - r[2]) / 2; big("frbl", steps.map((p) => [y + p[1], SK - Math.min(p[0], m)])); }
      const mn = Math.min(r[1] - r[0], r[3] - r[2]) / 2, L = steps[steps.length - 1], n = 5, hAt = (i) => { for (let k = 0; k + 1 < steps.length; k++) if (i <= steps[k + 1][0]) { const t = (i - steps[k][0]) / Math.max(1e-4, steps[k + 1][0] - steps[k][0]); return steps[k][1] + (steps[k + 1][1] - steps[k][1]) * Math.max(0, t); } return L[1]; };
      if (q.mass !== false) for (let i = 0; i < n; i++) { const e = Math.min(mn, L[0]) * (i + 0.5) / n; H.mass(r[0] + e, r[1] - e, y - 0.1, y + hAt(e), r[2] + e, r[3] - e); }
      return y + L[1];
    };
    // the main gable: ridge along a ("a": gables on the sides) or along c ("c": a gable to the street)
    H.gable = function (axis, y, rise, lay, col, q) {
      q = Object.assign({}, q); const r = q.rect || RECT, vb = q.vergeB !== undefined ? q.vergeB : q.verge != null ? q.verge : 0.3;
      { const hw = (axis === "c" ? r[1] - r[0] : r[3] - r[2]) / 2, pt = rise / hw, ov = q.over != null ? q.over : 0.4, th = q.thick || 0.13, k = q.kick || 0; if (axis === "c" ? !q.rect : r[3] > SK - 0.01) big(axis === "c" ? "lr" : "fb", [[y - ov * pt * (k ? 0.45 : 1) + th, SK + ov]].concat(k ? [[y + rise * k + th, SK - hw * k]] : [], [[y + rise + th, SK - hw]])); }
      if (axis === "c") S.gable(r[0], r[1], r[2], r[3], y, rise, lay, col, Object.assign(q, { vergeB: vb }));
      else { const cm = (r[2] + r[3]) / 2, hw = (r[3] - r[2]) / 2; S.turn((r[0] + r[1]) / 2, cm, -Math.PI / 2, function () { S.gable(-hw, hw, -(r[1] - r[0]) / 2, (r[1] - r[0]) / 2, y, rise, lay, col, Object.assign(q, { vergeB: vb })); }); }
      if (q.mass !== false) for (let i = 0; i < 5; i++) { const e = (axis === "c" ? r[1] - r[0] : r[3] - r[2]) / 2 * (i + 0.5) / 5, h = y + rise * (i + 0.5) / 5; if (axis === "c") H.mass(r[0] + e, r[1] - e, y - 0.1, h, r[2], r[3]); else H.mass(r[0], r[1], y - 0.1, h, r[2] + e, r[3] - e); }
      return y + rise;
    };

    /* a gabled or hipped arm standing out of (or up from) the front of a face: drawn in that face's frame.
       q: a, w, d (out of the wall; negative: set back), y0, y1 (its walls), rise, back (how far its roof runs in), lay, col,
       roof [lay, col], wins [[a, w, sill, head, m]...] painted, k ..., verge, trim */
    H.gableBay = function (q) {
      const a0 = q.a - q.w / 2, a1 = q.a + q.w / 2, d = q.d || 0, y0 = q.y0 != null ? q.y0 : -0.25, hs = (q.wins || []).map(function (w) { return Object.assign({ t0: w[0] - w[1] / 2, t1: w[0] + w[1] / 2, y0: w[2], y1: w[3], rev: 0.1 }, w[4]); });
      if (d > 0.02) {
        S.wall(a0, a1, y0, q.y1, hs, d, q.lay, q.col, { revCol: q.rev });
        for (const s of [0, 1]) S.at2(1, function () { S.box(s ? a1 - 0.02 : a0, s ? a1 : a0 + 0.02, y0, q.y1, -0.2, d - 0.001, q.lay, q.col, "tbk" + (s ? "l" : "r")); });
        if (q.solid !== false && y0 < 2.5) H.solid(a0, a1, y0, q.y1, 0, d);
      }
      for (const h of hs) { S.sash(h.t0, h.t1, h.y0, h.y1, d, Object.assign({ deep: 0.09, frame: q.frame }, h)); if (q.dress) q.dress(h, S, d); }
      S.gable(a0, a1, -(q.back || 3), d, q.y1, q.rise, q.roof[0], q.roof[1], { over: q.over != null ? q.over : 0.35, verge: q.verge != null ? q.verge : 0.35, trim: q.trim, soffit: q.soffit, wallLay: q.gLay || q.lay, wallCol: q.gCol != null ? q.gCol : q.col, holes: q.gHoles, kick: q.kick, caps: q.caps, capLay: q.capLay, tails: q.tails, gutter: q.gutter, board: q.board, wallC: 0.001 });
      return q.y1 + q.rise;
    };
    /* a window standing in a roof slope, in the frame of the face it looks from. c: its front's plane; y: its sill line's foot;
       q: w, h, back (how far it runs in), kind gable | hip | shed | arch, lay/col cheeks, roof [lay, col], frame, trim */
    H.dormer = function (a, y, c, q) {
      const w = q.w || 1.3, h = q.h || 1.5, b = q.back || 2.4, a0 = a - w / 2, a1 = a + w / 2, fr = q.trim != null ? q.trim : 0xf0ede4, m = 0.15, ar = q.arch || (q.kind === "arch" ? w * 0.3 : 0);
      S.box(a0, a1, y - 0.6, y + h, c - b, c, q.lay || "plain", q.col != null ? q.col : fr, "kbt");
      S.box(a0 - 0.02, a1 + 0.02, y - 0.62, y + h, c, c + 0.03, "plain", fr, "kbt");
      S.sash(a0 + m, a1 - m, y + 0.12, y + h - 0.14, c + 0.13, { deep: 0.08, frame: q.frame != null ? q.frame : fr, arch: ar, sill: true, nx: q.nx || 2, ny: q.ny, sillCol: fr });
      if (!ar) S.rake([[a0 + m, y + 0.12], [a0 + m, y + h - 0.14], [a1 - m, y + h - 0.14], [a1 - m, y + 0.12]], c + 0.03, P.archi(0.11, 0.05), "plain", fr); else S.rake([[a0 + m, y + 0.12]].concat(EK.arc(a, y + h - 0.14 - ar, w / 2 - m, Math.PI, 0, 8, ar), [[a1 - m, y + 0.12]]), c + 0.03, P.archi(0.11, 0.05), "plain", fr);
      const R = q.roof || ["slate", 0x555b63], over = q.over != null ? q.over : 0.16;
      if (q.kind === "hip") S.hip(a0, a1, c - b, c, y + h, [[-over, -0.02], [w / 2, w * 0.42]], R[0], R[1], { hips: q.caps, soffit: fr, fasciaH: 0.09, no: "k" });
      else if (q.kind === "shed") S.shed(a0, a1, c - b, c + 0.22, y + h, y + h + b * 0.22, R[0], R[1], { trim: fr });
      else if (q.kind === "arch") { const A = EK.arc(a, y + h, w / 2 + over, Math.PI, 0, 9, w * 0.34); for (let i = 0; i + 1 < A.length; i++) { const p = A[i], n = A[i + 1]; S.poly([[p[0], p[1], c + 0.2], [n[0], n[1], c + 0.2], [n[0], n[1], c - b], [p[0], p[1], c - b]], "seam", R[1]); } S.panel(A, c + 0.05, "plain", fr); S.rake(A, c + 0.02, [[-0.1, 0], [-0.1, 0.16], [0.02, 0.2], [0.02, 0]], "plain", fr); }
      else S.gable(a0, a1, c - b, c, y + h, w * (q.pitch || 0.5), R[0], R[1], { over: over, verge: 0.18, trim: fr, wallLay: q.gLay || "plain", wallCol: q.gCol != null ? q.gCol : fr, board: 0.14, thick: 0.07, wallC: 0.03, caps: q.caps });
      return H;
    };
    /* a bay window standing on a face: path from EK.plan; storeys k0..k1; q: lay, col, trim, sill, head (within a storey), split (the
       corner piers' width), roof "hip" | "deck" | "dome" | "none" with roofLay, roofCol, roofH, nx, ny, cornice, base */
    H.bay = function (path, q) {
      const y0 = q.y0 != null ? q.y0 : (q.k0 || 0) * FH, k0 = q.k0 || 0, k1 = q.k1 != null ? q.k1 : k0, y1 = q.y1 != null ? q.y1 : (k1 + 1) * FH - 0.15, pier = q.pier != null ? q.pier : 0.16, tr = q.trim != null ? q.trim : 0xf0ede4, foot = q.k0 ? y0 : -0.25, dress = q.dress;
      S.each(path, function (l) {
        const hs = []; if (l > pier * 2 + 0.35) for (let k = k0; k <= k1; k++) { const n = Math.max(1, Math.round((l - pier) / (q.maxW || 1.7))), g = (l - pier * (n + 1)) / n; for (let i = 0; i < n; i++) hs.push({ t0: pier + i * (g + pier), t1: pier + i * (g + pier) + g, y0: k * FH + (q.sill != null ? q.sill : 0.75), y1: k * FH + (q.head != null ? q.head : 2.75), arch: q.arch ? Math.min(g / 2, q.arch) : 0 }); }
        S.wall(0, l, foot, y1, hs, 0, q.lay, q.col, { rev: 0.09, revCol: tr });
        for (const h of hs) { S.sash(h.t0, h.t1, h.y0, h.y1, 0, { deep: 0.09, arch: h.arch, frame: q.frame != null ? q.frame : tr, nx: q.nx, ny: q.ny, sill: false }); if (dress) dress(h, S, 0); else if (q.panel) { const pb = h.y0 - 0.62; if (pb > foot + 0.1) S.rake([[h.t0 + 0.06, pb], [h.t0 + 0.06, h.y0 - 0.16], [h.t1 - 0.06, h.y0 - 0.16], [h.t1 - 0.06, pb]], 0, [[-0.05, 0], [-0.05, 0.03], [0, 0.03], [0, 0]], "plain", tr, { closed: true }); } }
      });
      for (let k = k0; k <= k1; k++) { S.sweep(path, k * FH + (q.sill != null ? q.sill : 0.75) - 0.1, P.string(0.1, 0.07), "plain", tr); if (k > k0) S.sweep(path, k * FH - 0.12, P.string(0.2, 0.08), "plain", tr); }
      if (!q.k0) S.sweep(path, -0.25, P.base(0.6, 0.07), q.baseLay || q.lay, q.baseCol != null ? q.baseCol : sh(q.col, 0.9)); else S.sweep(path, y0 - 0.02, P.string(0.18, 0.08), "plain", tr);
      const ch = q.cornice != null ? q.cornice : 0.28; S.sweep(path, y1, P.cornice(ch, ch * 0.95), "plain", tr);
      const yt = y1 + ch, xs = path.map((p) => p[0]), cs = path.map((p) => p[1]), am = (Math.min.apply(0, xs) + Math.max.apply(0, xs)) / 2, dm = Math.max.apply(0, cs);
      if (q.roof === "deck") { S.floor(path, yt + 0.02, "seam", q.roofCol != null ? q.roofCol : 0x6b6f73); if (q.rail) S.railing(path.map((p) => [p[0] + (p[0] < am ? 0.08 : -0.08), Math.max(0, p[1] - 0.08)]), yt + 0.02, 0.9, q.rail); else if (q.balus) S.balustrade(path.map((p) => [p[0] + (p[0] < am ? 0.16 : -0.16), Math.max(0, p[1] - 0.16)]), yt + 0.02, 0.85, tr, { ends: false, bay: 1.5, pier: 0.26 }); }
      else if (q.roof === "dome") { const r = Math.max(dm, 0.5), h = q.roofH || 0.8, w = (Math.max.apply(0, xs) - Math.min.apply(0, xs)) / 2 + 0.2; for (let i = 0; i < 4; i++) { const t = (j) => Math.cos(j / 4 * 1.5708), u = (j) => Math.sin(j / 4 * 1.5708); for (let j = 0; j + 1 < path.length; j++) { const p = path[j], n = path[j + 1], g = (v, e) => [am + (v[0] - am) * (1 + 0.2 / w) * t(e), yt + h * u(e), v[1] * (1 + 0.2 / r) * t(e)]; S.poly([g(p, i), g(n, i), g(n, i + 1), g(p, i + 1)].filter((v, x, A) => !(i === 3 && x === 3)), q.roofLay || "seam", q.roofCol != null ? q.roofCol : 0x5f8f7c); } } }
      else if (q.roof !== "none") S.spire(path, yt, yt + (q.roofH || dm * 0.75), am, 0, q.roofLay || "slate", q.roofCol != null ? q.roofCol : 0x555b63, { over: 0.14, eave: false, drop: 0, kick: 0.05 });
      if (q.k0) { const n = 4, dp = q.corbel || 0.6; for (let i = 0; i < n; i++) { const t = (i + 1) / n, f = path.map((p) => [am + (p[0] - am) * (0.55 + 0.45 * t), p[1] * t]); S.sweep(f, y0 - dp + dp * i / n, [[-0.3, 0], [0, 0], [0.0, dp / n + 0.001]], "plain", sh(tr, 0.94), { open: true }); S.floor(f, y0 - dp + dp * i / n, "plain", sh(tr, 0.8), { down: true }); } }
      else H.solid(Math.min.apply(0, xs) + 0.05, Math.max.apply(0, xs) - 0.05, -0.2, y1, 0, dm * (path.length > 6 ? 0.8 : 0.92));
      return yt;
    };
    /* a round or many-sided tower: centre (a, c), radius r, n sides, y1 its eaves. q: lay, col, wins (per side fn(i, l) -> [[y0, y1, w, arch]]),
       bands [y...], roofH, roofLay, roofCol, over, trim, brackets, finial, from/to the sides to draw */
    H.turret = function (a, c, r, y1, q) {
      const n = q.n || 16, y0 = q.y0 != null ? q.y0 : -0.25, path = EK.arc(a, c, r, Math.PI * 2, 0, n).slice(0, -1), tr = q.trim != null ? q.trim : 0xf0ede4, L = 2 * r * Math.sin(Math.PI / n), CL = { closed: true };
      S.each(path, function (l, i) {
        const hs = q.wins ? (q.wins(i, l) || []).map((w) => ({ t0: l / 2 - w[2] / 2, t1: l / 2 + w[2] / 2, y0: w[0], y1: w[1], arch: w[3] || 0 })) : [];
        S.wall(0, l, y0, y1, hs, 0, q.lay, q.col, { rev: 0.1, revCol: tr });
        for (const h of hs) { S.sash(h.t0, h.t1, h.y0, h.y1, 0, { deep: 0.1, arch: h.arch, frame: q.frame != null ? q.frame : tr, nx: q.nx, ny: q.ny, sillCol: tr }); if (q.dress) q.dress(h, S, 0); }
      }, true);
      for (const b of q.bands || []) S.sweep(path, b, P.string(0.2, 0.08), "plain", tr, CL);
      if (y0 < 0.5) { S.sweep(path, y0, P.base(q.baseH || 0.75, 0.09), q.baseLay || q.lay, q.baseCol != null ? q.baseCol : sh(q.col, 0.88), CL); H.solid(a - r * 0.92, a + r * 0.92, y0, y1, c - r * 0.92, c + r * 0.92); }
      else { const dp = q.corbel || r, m = 6; S.lathe(a, c, y0 - dp, Array.from({ length: m + 1 }, (_, i) => [r * Math.sin(i / m * 1.5708) * 1.0, dp * i / m]), n, q.corbelLay || "plain", q.corbelCol != null ? q.corbelCol : sh(tr, 0.93), { from: Math.PI / n, to: Math.PI / n + Math.PI * 2 }); }
      S.sweep(path, y1 - 0.34, P.cornice(0.36, 0.2), "plain", tr, CL);
      if (q.roofH) S.spire(path, y1, y1 + q.roofH, a, c, q.roofLay || "slate", q.roofCol, { closed: true, smooth: n > 9, over: q.over != null ? q.over : 0.4, kick: q.kick != null ? q.kick : 0.18, soffit: tr, fascia: tr, brackets: q.brackets, bracketH: 0.34, pair: false, bracketStep: 0.8, finial: q.finial, finialH: q.finialH, drop: q.drop });
      H.mass(a - r * 0.7, a + r * 0.7, Math.max(top, y0), y1 + (q.roofH || 0.3) * 0.4, c - r * 0.7, c + r * 0.7);
      return path;
    };

    /* THE PORTICO: columns before a face. q: a, w, n columns (or at [...]), d deep, y1 (the entablature's foot), order, r, col, ent (the
       entablature's height), ped (a pediment's pitch) | balus (a balustrade over it), deck height, floor lay/col, steps "front" | "wide" | null,
       antae, pair (doubled columns), ceil, bare (it stands on a terrace of its host's), flutes */
    H.portico = function (q) {
      const a = q.a || 0, w = q.w, d = q.d, r = q.r, col = q.col, dk = q.deck != null ? q.deck : 0.15, a0 = a - w / 2, a1 = a + w / 2, y1 = q.y1, eh = q.ent || 0.7, F = [[a0, 0], [a0, d], [a1, d], [a1, 0]], fl = q.floor || ["slab", 0xcfc6b2], cz = d - r * 1.5, lx = r * 1.5;
      if (!q.bare) { S.box(a0, a1, -0.25, dk - 0.06, 0, d, q.baseLay || "ashlar", q.baseCol != null ? q.baseCol : sh(col, 0.9), "btk"); S.box(a0 - 0.05, a1 + 0.05, dk - 0.06, dk, 0, d + 0.05, fl[0], fl[1], "bk"); H.plat(a0 - 0.05, a1 + 0.05, 0, d + 0.05, dk); }
      if (dk > 0.2 && !q.bare) { H.solid(a0, a0 + 0.1, -0.2, dk - 0.02, 0, d); H.solid(a1 - 0.1, a1, -0.2, dk - 0.02, 0, d); }
      const at = q.at || Array.from({ length: q.n || 4 }, (_, i) => a0 + lx + (w - 2 * lx) * i / ((q.n || 4) - 1)), put = function (x, c) { S.column(x, c, dk, y1 - dk, r, col, { order: q.order, seg: q.seg, flutes: q.flutes }); H.solid(x - r, x + r, dk, y1, c - r, c + r); };
      for (const x of at) { if (q.pair) { put(x - r * 1.45, cz); put(x + r * 1.45, cz); } else put(x, cz); }
      if (q.sides) for (const s of [0, 1]) for (let i = 1; i < q.sides; i++) put(s ? at[at.length - 1] : at[0], cz * i / q.sides);
      if (q.antae !== false) for (const x of [at[0], at[at.length - 1]]) S.pilaster(x, r * 2, dk, y1, SK, 0.12, col);
      const bx = r * 1.1, b0 = at[0] - (q.pair ? r * 1.45 : 0) - bx, b1 = at[at.length - 1] + (q.pair ? r * 1.45 : 0) + bx, bz = cz + bx, E = [[b0, 0], [b0, bz], [b1, bz], [b1, 0]], th = r * 2.0;
      // architrave, frieze: a beam round three sides; the ceiling behind it
      S.box(b0, b1, y1, y1 + eh * 0.72, bz - th, bz, "plain", col, "t"); for (const s of [0, 1]) S.box(s ? b1 - th : b0, s ? b1 : b0 + th, y1, y1 + eh * 0.72, 0, bz - th, "plain", col, "tkf");
      S.sweep(E, y1 + eh * 0.28, P.string(0.07, 0.035), "plain", col, { open: true }); S.sweep(E, y1 + eh * 0.72, P.cornice(eh * 0.4, eh * 0.42), "plain", col, { open: true });
      if (!S.low && (q.order === "ionic" || q.order === "corinthian") || q.dentils) S.eaves(E, false, y1 + eh * 0.74 + 0.16, 0.02, { dentils: col, soffit: col, fasciaH: 0.02 });
      S.poly([[b0 + th, y1 + 0.14, 0], [b1 - th, y1 + 0.14, 0], [b1 - th, y1 + 0.14, bz - th], [b0 + th, y1 + 0.14, bz - th]], q.ceil === "boards" ? "boards" : "plain", q.ceilCol != null ? q.ceilCol : sh(col, 0.9));
      const ty = y1 + eh * 1.12 + 0.05, pw = (b1 - b0) / 2 + eh * 0.42, am = (b0 + b1) / 2; let yTop = ty;
      if (q.ped) {
        const rs = pw * q.ped, rl = q.roof || ["slate", 0x50555c]; yTop = ty + rs;
        S.panel([[am - pw, ty - 0.03], [am + pw, ty - 0.03], [am, ty + rs + 0.03]], bz - 0.02, "plain", sh(col, 0.96), q.oculus ? [EK.arc(am, ty + rs * 0.36, q.oculus, 0, 6.2832, 16).slice(0, -1)] : null);
        S.rake([[am - pw, ty - 0.02], [am, ty + rs], [am + pw, ty - 0.02]], bz - 0.04, [[0, 0], [0, 0.08], [0.06, eh * 0.30], [0.14, eh * 0.34], [0.20, eh * 0.44], [0.24, eh * 0.44], [0.24, 0]], "plain", col);
        if (q.oculus) { S.sash(am - q.oculus, am + q.oculus, ty + rs * 0.36 - q.oculus, ty + rs * 0.36 + q.oculus, bz - 0.02, { arch: q.oculus, nx: 2, ny: 2, sill: false, frame: col, room: false }); S.rake(EK.arc(am, ty + rs * 0.36, q.oculus, Math.PI, -Math.PI, 18).slice(0, -1), bz - 0.02, P.archi(0.12, 0.07), "plain", col, { closed: true }); }
        const bk = q.back != null ? q.back : 0; for (const s of [-1, 1]) { const v = [[am + s * pw, ty + 0.2, bz + 0.05], [am, ty + rs + 0.22, bz + 0.05], [am, ty + rs + 0.22, -bk], [am + s * pw, ty + 0.2, -bk]]; S.poly(s < 0 ? v : v.reverse(), rl[0], rl[1]); } S.cap([am, ty + rs + 0.22, -bk], [am, ty + rs + 0.22, bz + 0.05], 0.08, rl[2] != null ? rl[2] : rl[1]);
      } else {
        S.poly([[b0 - 0.2, ty - 0.02, bz + 0.2], [b1 + 0.2, ty - 0.02, bz + 0.2], [b1 + 0.2, ty - 0.02, 0], [b0 - 0.2, ty - 0.02, 0]], "seam", 0x74787c);
        const R = [[b0 + 0.18, 0.05], [b0 + 0.18, bz - 0.18], [b1 - 0.18, bz - 0.18], [b1 - 0.18, 0.05]];
        if (q.balus) S.balustrade(R, ty, 0.9, col, { bay: 2.2, urns: q.urns, ends: false }); else if (q.rail != null) S.railing(R, ty, 0.95, q.rail, { belly: q.belly });
      }
      if (q.steps) { const sw = q.steps === "wide" ? w - 0.2 : q.stepW || Math.min(w - 0.4, 3.2); H.steps(a - sw / 2, a + sw / 2, d + 0.04, -0.02, dk, q.stepLay || "slab", fl[1], { cheeks: q.cheeks !== false && dk > 0.3, wing: q.steps === "splay" ? 0.8 : 0 }); }
      return yTop;
    };
    /* A VERANDA round a plan path (its walls' side to the right): posts, a rail between them, a shed or flat roof. q: d deep (the path is its outer edge,
       inner the house), y1 the plate, post {kind: "turned" | "square" | "column" | "iron", w}, step, rail "turned" | "square" | "iron" | null, gaps [[i, t0, t1]],
       roof {lay, col, rise}, deck, frieze "spindle" | "bracket" | "jig" | null, trim, floor */
    H.veranda = function (path, inner, q) {
      const tr = q.trim != null ? q.trim : 0xf0ede4, dk = q.deck != null ? q.deck : 0.34, y1 = q.y1, post = q.post || {}, pw = post.w || 0.14, y0 = q.y0 != null ? q.y0 : dk, up = q.y0 != null;
      const fl = path.concat(inner.slice().reverse()); S.floor(fl, y0, "boards", q.floor != null ? q.floor : 0x9a9284, { rot: true }); S.floor(fl, y0 - 0.16, "boards", sh(tr, 0.8), { down: true });
      S.sweep(path, y0 - 0.16, [[-0.04, 0], [0.03, 0.02], [0.03, 0.12], [0.06, 0.13], [0.06, 0.16], [-0.02, 0.165]], "plain", tr);
      if (!up) { S.sweep(path, -0.25, [[-0.1, 0], [-0.1, dk + 0.1]], q.skirtLay || "boards", q.skirt != null ? q.skirt : sh(tr, 0.7), { open: true }); }
      S.sweep(path, y1 - 0.24, [[-pw / 2 - 0.02, 0], [pw / 2, 0], [pw / 2, 0.2], [0, 0.24]], "plain", tr); S.sweep(path, y1 - 0.24, [[-pw / 2 - 0.02, 0.24], [-pw / 2 - 0.02, 0]], "plain", tr, { open: true });
      const n = path.length;
      for (let i = 0; i + 1 < n; i++) {
        const p = path[i], e = path[i + 1], l = Math.hypot(e[0] - p[0], e[1] - p[1]), m = Math.max(1, Math.round(l / (q.step || 2.4))); if (l < 0.3) continue;
        const gaps = (q.gaps || []).filter((g) => g[0] === i);
        S.turn(p[0], p[1], Math.atan2(e[1] - p[1], e[0] - p[0]), function () {
          for (let j = i ? 1 : 0; j <= m; j++) {
            const x = l * j / m; if (gaps.some((g) => x > g[1] + 0.05 && x < g[2] - 0.05)) continue; const h = y1 - 0.24 - y0;
            if (post.kind === "column") S.column(x, 0, y0, h, pw / 2, tr, { order: post.order || "tuscan", seg: 14 });
            else if (post.kind === "iron") { for (const s of [-0.11, 0.11]) S.box(x + s - 0.014, x + s + 0.014, y0, y1 - 0.24, -0.014, 0.014, "plain", post.col || 0x1d1f21, "bt"); if (!S.low) for (let z = 0; z < 6; z++) S.rake(EK.arc(x, y0 + h * (z + 0.5) / 6, 0.09, Math.PI, -Math.PI, 8).slice(0, -1), -0.01, [[-0.012, 0], [-0.012, 0.02], [0.012, 0.02], [0.012, 0]], "plain", post.col || 0x1d1f21, { closed: true }); }
            else if (post.kind === "turned") { S.box(x - pw / 2, x + pw / 2, y0, y0 + 1.0, -pw / 2, pw / 2, "plain", tr, "b"); S.box(x - pw / 2, x + pw / 2, y1 - 0.24 - 0.55, y1 - 0.24, -pw / 2, pw / 2, "plain", tr, "t"); const H0 = h - 1.55; S.lathe(x, 0, y0 + 1.0, [[0.5, 0], [0.5, 0.03], [0.3, 0.07], [0.52, 0.14], [0.55, 0.2], [0.36, 0.3], [0.33, 0.75], [0.5, 0.84], [0.5, 0.88], [0.3, 0.93], [0.5, 1]].map((v) => [v[0] * pw, v[1] * H0]), 9, "plain", tr); }
            else { S.box(x - pw / 2, x + pw / 2, y0, y1 - 0.24, -pw / 2, pw / 2, "plain", tr, "bt"); S.box(x - pw / 2 - 0.03, x + pw / 2 + 0.03, y0, y0 + 0.18, -pw / 2 - 0.03, pw / 2 + 0.03, "plain", tr, "b"); S.box(x - pw / 2 - 0.03, x + pw / 2 + 0.03, y1 - 0.34, y1 - 0.24, -pw / 2 - 0.03, pw / 2 + 0.03, "plain", tr, "t"); }
            H.solid(x - pw / 2, x + pw / 2, y0, y1 - 0.24, -pw / 2, pw / 2);
            if (q.frieze && !EK.lite) for (const s of [-1, 1]) { const b = x + s * pw / 2; if (b < 0.02 || b > l - 0.02) continue; const R = 0.42, A = EK.arc(b + s * R, y1 - 0.24 - R, R, s > 0 ? Math.PI : 0, Math.PI / 2, 6); for (const c of [-0.02, 0.02]) { const v = A.concat([[b, y1 - 0.24]]); S.at2(c > 0 ? 1 : -1, function () { S.panel(v, 0.02, "plain", tr); }); } for (let z = 0; z + 1 < A.length; z++) { const u = [[A[z][0], A[z][1], -0.02], [A[z][0], A[z][1], 0.02], [A[z + 1][0], A[z + 1][1], 0.02], [A[z + 1][0], A[z + 1][1], -0.02]]; S.poly(s > 0 ? u.reverse() : u, "plain", tr); } }
          }
          if (q.frieze === "spindle") { const yb = y1 - 0.24 - 0.36; S.box(0, l, yb, yb + 0.05, -0.02, 0.02, "plain", tr); const c = Math.round(l / (S.low ? 0.26 : 0.14)); for (let j = 1; j < c; j++) S.box(l * j / c - 0.013, l * j / c + 0.013, yb + 0.05, y1 - 0.24, -0.013, 0.013, "plain", tr, "tb"); }
          const run = [[0.02, l - 0.02]]; for (const g of gaps) { const L = run.pop(); run.push([L[0], g[1]], [g[2], L[1]]); }
          if (q.rail) for (const g of run) {
            if (g[1] - g[0] < 0.25) continue; const rh = 0.92, pt = q.rail === "iron" ? post.col || 0x1d1f21 : tr;
            if (q.rail === "iron") S.railing([[g[0], 0], [g[1], 0]], y0, rh, pt, { scroll: true });
            else if (q.rail === "x") { S.box(g[0], g[1], y0 + rh - 0.07, y0 + rh, -0.045, 0.045, "plain", tr); S.box(g[0], g[1], y0 + 0.08, y0 + 0.15, -0.03, 0.03, "plain", tr); const z = Math.max(1, Math.round((g[1] - g[0]) / 1.1)); for (let j = 0; j < z; j++) { const u0 = g[0] + (g[1] - g[0]) * j / z, u1 = g[0] + (g[1] - g[0]) * (j + 1) / z; S.beam([u0, y0 + 0.13, 0.008], [u1, y0 + rh - 0.06, 0.008], 0.03, 0.05, "plain", tr); S.beam([u0, y0 + rh - 0.06, -0.008], [u1, y0 + 0.13, -0.008], 0.03, 0.05, "plain", tr); S.box(u1 - 0.03, u1 + 0.03, y0 + 0.1, y0 + rh - 0.06, -0.025, 0.025, "plain", tr, "bt"); } }
            else { S.box(g[0], g[1], y0 + rh - 0.07, y0 + rh, -0.05, 0.05, "plain", tr); S.box(g[0], g[1], y0 + 0.08, y0 + 0.14, -0.035, 0.035, "plain", tr); const z = Math.max(1, Math.round((g[1] - g[0]) / (S.low ? 0.24 : 0.15))); for (let j = 0; j < z; j++) { const u = g[0] + (g[1] - g[0]) * (j + 0.5) / z; if (q.rail === "turned" && !S.low) S.lathe(u, 0, y0 + 0.13, [[0.02, 0], [0.034, 0.27], [0.018, 0.56], [0.026, 0.65], [0.018, 0.72]], 5, "plain", tr); else S.box(u - 0.016, u + 0.016, y0 + 0.13, y0 + rh - 0.06, -0.016, 0.016, "plain", tr, "bt"); } }
            H.solid(g[0], g[1], y0, y0 + rh, -0.05, 0.05);
          }
        });
      }
      // walkable, and its roof
      const xs = fl.map((p) => p[0]), cs = fl.map((p) => p[1]); if (q.plats) for (const r of q.plats) H.plat(r[0], r[1], r[2], r[3], y0); else H.plat(Math.min.apply(0, xs), Math.max.apply(0, xs), Math.min.apply(0, cs), Math.max.apply(0, cs), y0);
      const R = q.roof; if (!R) return y1;
      const ov = 0.32, ry = y1 + (R.rise != null ? R.rise : 0.55), O2 = EK.offset(path, ov), I2 = inner;
      for (let i = 0; i + 1 < n; i++) { const j = Math.min(I2.length - 2, i), a = O2[i], b = O2[i + 1], e = I2[Math.min(i, I2.length - 1)], g = I2[Math.min(i + 1, I2.length - 1)]; S.poly(dedupe([[a[0], y1 + 0.03, a[1]], [b[0], y1 + 0.03, b[1]], [g[0], ry, g[1]], [e[0], ry, e[1]]]), R.lay, R.col); if (R.caps != null && i) S.cap([a[0], y1 + 0.03, a[1]], [e[0], ry, e[1]], 0.05, R.caps); }
      S.eaves(path, false, y1, ov, { soffit: tr, fascia: tr, fasciaH: 0.12, gutter: R.gutter, dentils: q.dentils ? tr : null });
      const cl = q.ceil != null ? q.ceil : 0xbcd0cf; S.floor(fl, y1 - 0.12, "boards", cl, { down: true });
      for (const e of [0, n - 1]) { const a = O2[e], b = I2[e ? I2.length - 1 : 0], v = [[a[0], y1 - 0.02, a[1]], [a[0], y1 + 0.03, a[1]], [b[0], ry, b[1]], [b[0], y1 - 0.02, b[1]]]; S.poly(v, "plain", tr); S.poly(v.reverse(), "plain", tr); }
      return ry;
    };
    function dedupe(v) { return v.filter((p, i) => { const q = v[(i + 1) % v.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-3; }); }

    /* AN ARCADE: a wall slab a0..a1 standing c0..c1, y0..y1, cut by n arches through it. q: pier width, spring height, lay, col, col2 (capitals),
       columns (round shafts in place of piers), rise */
    H.arcade = function (a0, a1, y0, y1, c0, c1, n, q) {
      const pw = q.pier || 0.45, g = (a1 - a0 - pw * (n + 1)) / n, sp = q.spring, R = g / 2, ry = q.rise || R, hs = [], lay = q.lay || "stucco", col = q.col, cp = q.cap != null ? q.cap : sh(col, 1.05), N = EK.lite ? 8 : 14;
      for (let i = 0; i < n; i++) { const t0 = a0 + pw + i * (g + pw); hs.push({ t0: t0, t1: t0 + g, y0: y0 - 1, y1: sp + ry, arch: ry, noRev: true }); }
      const up = hs.map((h) => Object.assign({}, h, { y0: sp }));
      const wallAt = function (c, back) { const draw = function () { const L = q.columns ? up : hs, b = q.columns ? sp : y0; for (const r of EK.around(a0, a1, b, y1, L)) S.poly([[r[0], r[2], c], [r[1], r[2], c], [r[1], r[3], c], [r[0], r[3], c]], lay, col); for (const h of hs) { const A = EK.arc((h.t0 + h.t1) / 2, sp, R, Math.PI, 0, N, ry); for (let i = 0; i + 1 < A.length; i++) S.poly([[A[i][0], A[i][1], c], [A[i + 1][0], A[i + 1][1], c], [A[i + 1][0], h.y1, c], [A[i][0], h.y1, c]], lay, col); } }; if (back) S.at2(-1, function () { const k = c; c = -k; draw(); }); else draw(); };
      wallAt(c1, false); wallAt(c0, true);
      for (const h of hs) { const m = (h.t0 + h.t1) / 2, A = EK.arc(m, sp, R, Math.PI, 0, N, ry); for (let i = 0; i + 1 < A.length; i++) S.poly([[A[i][0], A[i][1], c1], [A[i][0], A[i][1], c0], [A[i + 1][0], A[i + 1][1], c0], [A[i + 1][0], A[i + 1][1], c1]], lay, sh(col, 0.85)); if (q.archi !== false) S.rake(EK.arc(m, sp, R, Math.PI, 0, N, ry), c1, P.archi(q.archiW || 0.16, 0.05), "plain", cp); }
      for (let i = 0; i <= n; i++) {
        const p0 = a0 + i * (g + pw), p1 = p0 + pw, m = (p0 + p1) / 2, cm = (c0 + c1) / 2;
        if (q.columns) { const r = q.columns; S.column(m, cm, y0, sp - y0, r, cp, { order: q.order || "tuscan", seg: 14 }); H.solid(m - r, m + r, y0, sp, cm - r, cm + r); if (pw > r * 2.4) S.box(p0, p1, sp - 0.14, sp, c0, c1, "plain", cp); }
        else { for (const s of [0, 1]) { const x = s ? p1 : p0, v = [[x, y0, c1], [x, y0, c0], [x, sp, c0], [x, sp, c1]]; S.poly(s ? v : v.reverse(), lay, sh(col, 0.92)); } S.sweep([[p0, c0], [p0, c1], [p1, c1], [p1, c0]], sp - 0.16, P.string(0.16, 0.06), "plain", cp, { open: true }); S.sweep([[p0, c0], [p0, c1], [p1, c1], [p1, c0]], y0, P.base(0.3, 0.05), "plain", cp, { open: true }); H.solid(p0, p1, y0, y1, c0, c1); }
      }
      for (const s of [0, 1]) { const x = s ? a1 : a0, b = q.columns ? sp : y0, v = [[x, b, c1], [x, b, c0], [x, y1, c0], [x, y1, c1]]; S.poly(s ? v : v.reverse(), lay, col); }
      S.poly([[a0, y1, c1], [a1, y1, c1], [a1, y1, c0], [a0, y1, c0]], lay, col);
      return hs;
    };

    /* A MASS OF ITS OWN: a wing, a garage, a lodge, a pavilion. In the frame of the moment: a0..a1, c0..c1 (c1 its front), y0..y1.
       q: lay, col, wins { f|r|b|l: [[a, w, y0, y1, m]] } a from that wall's middle, dress(h, S), base, string [y...], cornice [h, p], frame,
       quoins, doors { f: [[a, w, h]] } drawn shut, noSolid */
    H.block = function (a0, a1, c0, c1, y1, q) {
      const y0 = q.y0 != null ? q.y0 : -0.25, am = (a0 + a1) / 2, cm = (c0 + c1) / 2, hw = (a1 - a0) / 2, hd = (c1 - c0) / 2, V = q.wins || {}, tr = q.trim != null ? q.trim : 0xf0ede4;
      const SIDE = { f: [0, hw, hd], r: [-Math.PI / 2, hd, hw], b: [Math.PI, hw, hd], l: [Math.PI / 2, hd, hw] };
      for (const k of KEYS) {
        if (q.no && q.no.includes(k)) continue; const s = SIDE[k];
        S.turn(am, cm, s[0], function () {
          S.turn(0, s[2], 0, function () {
            const hs = (V[k] || []).map((w) => Object.assign({ t0: w[0] - w[1] / 2, t1: w[0] + w[1] / 2, y0: w[2], y1: w[3] }, w[4])), open = q.open && q.open[k] || [];
            S.wall(-s[1], s[1], y0, y1, hs.concat(open), 0, q.lay, q.col, { rev: q.rev != null ? q.rev : 0.12, revCol: q.revCol });
            for (const h of hs) { if (h.solid !== undefined) { S.box(h.t0, h.t1, Math.max(y0, h.y0), h.y1, -0.1, -0.06, h.solid[0], h.solid[1], "kb"); } else S.sash(h.t0, h.t1, h.y0, h.y1, 0, Object.assign({ deep: q.rev != null ? q.rev : 0.12, frame: q.frame, sillCol: tr }, h)); if (q.dress) q.dress(h, S, 0); }
          });
        });
      }
      const R = [[a0, c1], [a1, c1], [a1, c0], [a0, c0]], CL = { closed: true };
      if (q.base) S.sweep(R, y0, P.base(q.base[0] - y0, q.base[1] || 0.07), q.base[2] || q.lay, q.base[3] != null ? q.base[3] : sh(q.col, 0.88), q.baseOpen ? { open: true } : CL);
      for (const s of q.strings || []) S.sweep(R, s, P.string(0.18, 0.07), "plain", tr, CL);
      if (q.cornice) S.sweep(R, y1, P.cornice(q.cornice[0], q.cornice[1]), "plain", tr, CL);
      if (q.quoins) for (const s of [-1, 1]) for (const e of [-1, 1]) S.quoins(am + s * hw, cm + e * hd, s, e, Math.max(0, y0), y1, 0.36, 0.52, 0.045, q.quoins[0], q.quoins[1]);
      if (!q.noSolid) H.solid(a0, a1, y0, y1, c0, c1);
      return H;
    };
    // a run of garage doors in the wall c, drawn shut: panelled carriage doors a0.. each w wide
    H.carriageDoors = function (list, c, h, q) {
      const col = q.col, tr = q.trim;
      for (const d of list) {
        const a0 = d[0] - d[1] / 2, a1 = d[0] + d[1] / 2, ar = q.arch || 0;
        S.box(a0, a1, 0.02, h, c - 0.12, c - 0.07, "boards", col, "kb", { rot: true });
        for (let s = 0; s < 2; s++) { const l0 = a0 + s * (a1 - a0) / 2 + 0.03, l1 = l0 + (a1 - a0) / 2 - 0.06, st = 0.11; for (const b of [[l0, l0 + st, 0.03, h], [l1 - st, l1, 0.03, h], [l0 + st, l1 - st, 0.03, 0.2], [l0 + st, l1 - st, h * 0.56, h * 0.56 + 0.12], [l0 + st, l1 - st, h - 0.14, h]]) S.box(b[0], b[1], b[2], b[3], c - 0.07, c - 0.035, "plain", sh(col, 1.08), "k"); S.beam([l0 + st, 0.2, c - 0.055], [l1 - st, h * 0.56, c - 0.055], 0.03, 0.1, "plain", sh(col, 1.08)); const g0 = l0 + st, g1 = l1 - st, y0 = h * 0.56 + 0.12, y1 = h - 0.14; S.box(g0, g1, y0, y1, c - 0.07, c - 0.062, "plain", 0x20282e, "k"); for (let i = 1; i < 3; i++) S.box(g0 + (g1 - g0) * i / 3 - 0.012, g0 + (g1 - g0) * i / 3 + 0.012, y0, y1, c - 0.062, c - 0.04, "plain", sh(col, 1.08), "k"); S.box(s ? l0 + 0.05 : l1 - 0.08, s ? l0 + 0.08 : l1 - 0.05, h * 0.42, h * 0.52, c - 0.035, c + 0.0, "plain", 0x1a1a1c); }
        if (tr != null) S.surround({ t0: a0, t1: a1, y0: 0, y1: h, arch: ar }, c, 0.16, 0.05, tr, { foot: 0, key: q.key });
      }
    };

    /* THE FRONT DOOR'S FRAME, asked for beside H.paint and not within it: its lights are cut through the wall H.paint draws. q.kind: "fan" (fanlight and sidelights), "aedicule" (pilasters or columns and a pediment), "plain", "stone" (a deep moulded
       arch), q.col, depth, ped "gable" | "arch" | "flat", side (sidelights), fan (rise of the fanlight), order */
    H.doorcase = function (q) {
      const col = q.col, c = q.c != null ? q.c : SK, w = DW + 0.06, y1 = DH + 0.06, sd = q.side ? (q.sideW || 0.42) : 0, in0 = c - SK + 0.004, gl = c - Math.min(0.045, SK - 0.02), fr = q.frame != null ? q.frame : col, tot = w + (sd ? sd + 0.16 : 0), fan = q.fan || 0;
      // its lights stand in one opening with the door, cut through the skin: the glass set back in it
      if (sd || fan || q.transom) H.doorCut = { t0: -tot, t1: tot, y1: fan ? y1 + 0.12 + fan : q.transom ? y1 + 0.12 + q.transom : y1, arch: fan, rev: SK - 0.012 };
      H.on("f", function () {
        if (sd) for (const s of [-1, 1]) { const a0 = s < 0 ? -tot : w + 0.12, a1 = s < 0 ? -w - 0.12 : tot, dw = DW + 0.004; S.box(Math.min(s * dw, s * (w + 0.12)), Math.max(s * dw, s * (w + 0.12)), 0, y1, in0, c + 0.05, "plain", col, "kb"); S.box(a0, a1, -0.1, 0.64, in0, c + 0.03, "plain", fr, "k"); S.sash(a0 + 0.03, a1 - 0.03, 0.67, y1 - 0.04, gl + 0.05, { deep: 0.05, pane: "glassw", nx: 1, ny: 4, frame: fr, sill: false, fw: 0.045 }); }
        let yt = y1;
        if (fan) { S.box(-tot, tot, DH + 0.004, y1 + 0.12, in0, c + 0.07, "plain", col, "k"); const R = tot - 0.06, n = 7, y = y1 + 0.12; S.glass(EK.arc(0, y - 0.01, R + 0.05, 0, Math.PI, 14, fan), gl, "glassw"); for (let i = 0; i <= n; i++) { const t = Math.PI * i / n; S.beam([Math.cos(t) * R * 0.22, y + Math.sin(t) * fan * 0.22, gl + 0.014], [Math.cos(t) * R, y + Math.sin(t) * fan, gl + 0.014], 0.03, 0.03, "plain", fr); } S.rake(EK.arc(0, y, R * 0.22, Math.PI, 0, 8, fan * 0.22), gl, [[-0.02, 0], [-0.02, 0.035], [0.02, 0.035], [0.02, 0]], "plain", fr); S.rake(EK.arc(0, y, R * 0.66, Math.PI, 0, 12, fan * 0.66), gl, [[-0.012, 0], [-0.012, 0.03], [0.012, 0.03], [0.012, 0]], "plain", fr); S.rake([[-R, y - 0.02]].concat(EK.arc(0, y, R, Math.PI, 0, 16, fan), [[R, y - 0.02]]), c - 0.005, P.archi(0.17, 0.1), "plain", col); yt = y + fan + 0.17; const p = S.world(0, y + fan * 0.42, c + 0.014); if (S.pane) S.pane(p[0], p[1], p[2], R * 1.5, fan * 0.75, S.f.nx, S.f.nz); }
        else if (q.transom) { S.box(-tot, tot, DH + 0.004, y1 + 0.09, in0, c + 0.06, "plain", col, "k"); S.sash(-tot + 0.03, tot - 0.03, y1 + 0.11, y1 + 0.09 + q.transom, gl + 0.05, { deep: 0.05, pane: "glassw", nx: 6, ny: 1, frame: fr, sill: false, fw: 0.045 }); yt = y1 + 0.12 + q.transom; }
        if (q.kind === "aedicule") {
          const pw = q.pw || 0.34, px = tot + 0.04 + pw / 2, pd = q.d || 0.16, e = q.ent || 0.42, top2 = Math.max(yt + 0.04, q.y1 || 0);
          for (const s of [-1, 1]) { if (q.columns) { const r = pw * 0.42; S.box(s * px - pw / 2, s * px + pw / 2, 0, top2, c - 0.02, c + 0.06, "plain", col, "kbt"); S.column(s * px, c + 0.08 + r * 1.36, 0.0, top2, r, col, { order: q.order || "ionic", seg: 16 }); } else S.pilaster(s * px, pw, 0, top2, c - 0.01, pd, col); }
          const dp = q.columns ? pw * 0.42 * 2.8 + 0.1 : pd + 0.03, L = px + pw / 2 + 0.03, F = [[-L, c - 0.02], [-L, c + dp], [L, c + dp], [L, c - 0.02]];
          if (!q.fan && !q.transom) S.box(-tot - 0.02, tot + 0.02, y1 - 0.02, top2, c - 0.02, c + 0.03, "plain", col, "k");
          S.box(-L, L, top2, top2 + e, c - 0.02, c + dp, "plain", col, "kt"); S.sweep(F, top2 + e * 0.4, P.string(0.05, 0.03), "plain", col, { open: true }); S.sweep(F, top2 + e, P.cornice(0.2, 0.2), "plain", col, { open: true });
          const y2 = top2 + e + 0.22, hw = L + 0.2, bz = c + dp; S.poly([[-hw, y2, bz + 0.2], [hw, y2, bz + 0.2], [hw, y2, c - 0.02], [-hw, y2, c - 0.02]], "plain", sh(col, 0.9));
          if (q.ped === "gable" || q.ped === "broken") { const rs = hw * 0.4, br = q.ped === "broken"; S.panel([[-hw, y2 - 0.01], [hw, y2 - 0.01], [0, y2 + rs + 0.02]], bz - 0.02, "plain", sh(col, 0.95)); const pf = [[-0.02, -dp], [-0.02, 0.12], [0.05, 0.14], [0.09, 0.2], [0.13, 0.2], [0.13, -dp]]; if (br) { S.rake([[-hw, y2], [-hw * 0.26, y2 + rs * 0.74]], bz, pf, "plain", col); S.rake([[hw * 0.26, y2 + rs * 0.74], [hw, y2]], bz, pf, "plain", col); S.urn(0, bz - 0.12, y2 + 0.1, 0.7, col); } else S.rake([[-hw, y2], [0, y2 + rs], [hw, y2]], bz, pf, "plain", col); }
          else if (q.ped === "arch") { const rs = hw * 0.42; S.panel(EK.arc(0, y2, hw - 0.1, 0, Math.PI, 12, rs - 0.05), bz - 0.02, "plain", sh(col, 0.95)); S.rake(EK.arc(0, y2, hw, Math.PI, 0, 14, rs), bz, [[-0.02, -dp], [-0.02, 0.12], [0.05, 0.14], [0.09, 0.2], [0.13, 0.2], [0.13, -dp]], "plain", col); }
          H.topDoor = y2;
        } else if (q.kind === "stone") {
          const R = tot + 0.1, y = Math.max(yt, y1), rise = q.rise != null ? q.rise : R; const J = [[-R, 0], [-R, y]].concat(rise > 0.05 ? EK.arc(0, y, R, Math.PI, 0, 16, rise).slice(1, -1) : [], [[R, y], [R, 0]]); if (rise > 0.05 && !fan) { S.panel(EK.arc(0, y, R, 0, Math.PI, 16, rise), c + 0.015, "plain", q.tymp != null ? q.tymp : sh(col, 0.92)); }
          S.box(-R - 0.01, -DW - 0.03, 0, DH + 0.02, c - 0.02, c + 0.03, "plain", sh(col, 0.95), "kb"); S.box(DW + 0.03, R + 0.01, 0, DH + 0.02, c - 0.02, c + 0.03, "plain", sh(col, 0.95), "kb"); S.box(-R, R, DH + 0.02, y + 0.001, c - 0.02, c + 0.03, "plain", sh(col, 0.95), "k");
          S.rake(J, c - 0.01, [[0, 0], [0, 0.08], [0.08, 0.14], [0.10, 0.14], [0.12, 0.2], [0.22, 0.2], [0.24, 0.26], [0.34, 0.26], [0.36, 0.2], [0.36, 0]], q.lay || "plain", col); H.topDoor = y + rise + 0.36;
        } else { S.rake([[-tot, 0], [-tot, yt], [tot, yt], [tot, 0]], c - 0.01, P.archi(q.w || 0.2, 0.1), "plain", col); if (q.ped) { const y = yt + (q.w || 0.2) + 0.1, L = tot + (q.w || 0.2) + 0.05; S.box(-L, L, y - 0.1, y, c - 0.01, c + 0.07, "plain", col, "k"); S.sweep([[-L, c - 0.02], [-L, c + 0.07], [L, c + 0.07], [L, c - 0.02]], y, P.cornice(0.16, 0.2), "plain", col, { open: true }); if (q.ped === "gable") { const hw = L + 0.2; S.panel([[-hw + 0.1, y + 0.18], [hw - 0.1, y + 0.18], [0, y + 0.18 + hw * 0.4]], c + 0.09, "plain", sh(col, 0.95)); S.rake([[-hw, y + 0.18], [0, y + 0.18 + hw * 0.42], [hw, y + 0.18]], c - 0.01, [[-0.02, 0], [-0.02, 0.16], [0.05, 0.2], [0.1, 0.27], [0.13, 0.27], [0.13, 0]], "plain", col); } } H.topDoor = yt + 0.5; }
        if (sd && ctx.fine) ctx.fine.number = { t: tot + (q.kind === "aedicule" ? (q.pw || 0.34) + 0.34 : 0.62), n: c + 0.035 };      // (the house's number goes on the wall past the lights, not on their glass)
        if (q.lamps) for (const s of [-1, 1]) { const x = s * (tot + (q.kind === "aedicule" ? (q.pw || 0.34) + 0.34 : 0.62)), y = 1.95; S.box(x - 0.02, x + 0.02, y + 0.1, y + 0.16, c, c + 0.16, "plain", 0x1d1d1f, "k"); S.lathe(x, c + 0.18, y - 0.2, [[0.03, 0], [0.07, 0.05], [0.09, 0.27], [0.12, 0.29], [0.03, 0.38], [0.015, 0.44]], 6, "plain", 0x1d1d1f, { flat: true }); H.lamp(x, y - 0.02, c + 0.18, 0.075); }
      });
      return H;
    };
    // a flat roof's lantern, or a cupola on the ridge: centre (a, c), y its foot, w across; q: n sides, h, dome | spire, col, roofCol
    H.cupola = function (a, c, y, w, q) {
      const r = w / 2, h = q.h || w * 1.1, n = q.n || 8, off = Math.PI / n, col = q.col, path = EK.arc(a, c, r / Math.cos(off), Math.PI * 2 + off, off, n).slice(0, -1), CL = { closed: true };
      S.box(a - r * 1.12, a + r * 1.12, y - (q.sink || 1), y + 0.12, c - r * 1.12, c + r * 1.12, q.baseLay || "plain", q.baseCol != null ? q.baseCol : col, "b"); S.sweep([[a - r * 1.12, c + r * 1.12], [a + r * 1.12, c + r * 1.12], [a + r * 1.12, c - r * 1.12], [a - r * 1.12, c - r * 1.12]], y, P.string(0.14, 0.08), "plain", col, CL);
      S.each(path, function (l) { const m = Math.min(0.14, l * 0.16), hs = [{ t0: m, t1: l - m, y0: y + 0.35, y1: y + h - 0.2, arch: q.square ? 0 : Math.min(l / 2 - m, h * 0.25) }]; S.wall(0, l, y + 0.1, y + h, hs, 0, "plain", col, { rev: 0.06 }); if (q.louvre) { const z = Math.round((h - 0.6) / 0.13); for (let i = 0; i < z; i++) { const b = y + 0.36 + i * 0.13; S.poly([[m, b, -0.02], [l - m, b, -0.02], [l - m, b + 0.12, -0.1], [m, b + 0.12, -0.1]], "plain", sh(col, 0.8)); } } else S.sash(hs[0].t0, hs[0].t1, hs[0].y0, hs[0].y1, 0, { deep: 0.06, arch: hs[0].arch, frame: col, sill: false, room: q.room, nx: q.nx || 2, ny: q.ny || 3 }); }, true);
      S.sweep(path, y + h, P.cornice(0.22, 0.24), "plain", col, CL); const yr = y + h + 0.22;
      if (q.spire) S.spire(path, yr, yr + q.spire, a, c, q.roofLay || "seam", q.roofCol, { closed: true, over: 0.2, eave: false, drop: 0, finial: q.finial != null ? q.finial : col, finialH: 0.8 });
      else { const dh = q.domeH || r * 0.95; S.lathe(a, c, yr, [[1.12, 0], [1.1, 0.12], [1.0, 0.36], [0.82, 0.62], [0.55, 0.84], [0.25, 0.97], [0.0, 1]].map((p) => [p[0] * r, p[1] * dh]), 16, "seam", q.roofCol); S.finial(a, c, yr + dh - 0.05, q.finialH || 0.9, q.finial != null ? q.finial : col); }
      H.mass(a - r, a + r, y - 0.5, yr + 0.3, c - r, c + r);
      return yr;
    };

    // ---- THE END: draw, when the host says what the holes came to
    H.roofed = function (y) { if (fine) fine.roofed = true; return y; };
    H.tint = function (leaf, rail) { if (ctx.doorTint) ctx.doorTint(leaf, rail != null ? rail : sh(leaf, 1.25)); ctx.doorTint = null; return H; };      // (nulled: the kit would pick over it)
    H.paint = function (fn) {
      const hold = [{ f: "f", k: 0, t0: -DW, t1: DW, y0: -1, y1: DH, door: true, noRev: false, rev: 0.02 }];
      if (!fine) {                                                       // measured or tinted, not built
        const rch = o.reach || {}, wl = function (k, a, d, h, y, col) { const F = faces[k], q = F.half + d / 2, x = F.nx * q, z = F.nz * q; ctx.lbox(x, y, z, F.nx ? d : a, h, F.nx ? a : d, col); };
        for (const k of KEYS) { wl(k, faces[k].span, 0.1, top, top / 2, o.wall); if (rch[k]) wl(k, k === "f" ? H.doorW + 1 : 1, rch[k], 0.2, 0.05, o.wall); }
        ctx.lbox(0, top + (o.rise || 2) / 2, 0, ctx.w * 0.8, o.rise || 2, ctx.d * 0.8, o.roof != null ? o.roof : o.wall);
        return H;
      }
      if (o.roofed !== false) fine.roofed = true;
      if (o.frame != null) ctx.__winFrame = o.frame;
      for (const k of KEYS) fine.clad(faces[k].s, o.wall, faces[k].span * top);
      for (const p of H.ops) { const F = faces[p.f]; fine.openings.push({ s: F.s, k: p.k, t0: Math.min(p.t0 * F.sg, p.t1 * F.sg), t1: Math.max(p.t0 * F.sg, p.t1 * F.sg), y0: p.y0, y1: p.y1, style: p.style, op: p }); }
      if (ctx.crown) { const m = Math.min(ctx.w, ctx.d) * 0.3; if (o.roofed !== false) ctx.crown.boxes.push([-m, m, top, top + 1.6, -m, m]); }    // (a roof stands here: no plant on it, whatever the design draws)
      fine.finish = function (found, doors) {
        const kept = new Set(), hostHoles = [];
        for (const g of found) { const k = KEYS.find((q) => faces[q].s === g.s), F = faces[k], t0 = Math.min(g.t0 * F.sg, g.t1 * F.sg), t1 = Math.max(g.t0 * F.sg, g.t1 * F.sg); if (g.op && !kept.has(g.op)) { kept.add(g.op); g.op.t0 = t0; g.op.t1 = t1; g.op.y0 = g.y0; g.op.y1 = g.y1; if (g.op.arch) g.op.arch = Math.min(g.op.arch, (t1 - t0) / 2, g.y1 - g.y0 - 0.3); } else hostHoles.push({ f: k, k: g.k, t0: t0, t1: t1, y0: g.y0, y1: g.y1 }); }
        H.ops = H.ops.filter((p) => kept.has(p)).concat(hostHoles, doors.front ? [Object.assign(hold[0], H.doorCut)] : []);
        if (doors.back) { const F = faces.b; H.ops.push({ f: "b", k: 0, t0: Math.min(doors.back.t0 * F.sg, doors.back.t1 * F.sg), t1: Math.max(doors.back.t0 * F.sg, doors.back.t1 * F.sg), y0: -1, y1: doors.back.y1, door: true, back: true, rev: 0.02 }); }
        S.pane = fine.pane;
        try { H.on("f", function () { fn(S, H); }); } catch (e) { console.warn("great house: " + (e && e.stack || e)); }      // (what is drawn so far still stands)
        S.tell = fine.stands; const m = S.mesh("house"); if (m) fine.add(m);
        H.mesh = m; H.S = null;
      };
      return H;
    };
    return H;
  };
  // a plan path moved out to its left by d
  EK.offset = function (path, d) {
    const n = path.length, seg = (i) => { const p = path[i], q = path[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; };
    return path.map((p, i) => { const a = i ? seg(i - 1) : null, b = i < n - 1 ? seg(i) : null; if (!a || !b) { const m = a || b; return [p[0] + m[0] * d, p[1] + m[1] * d]; } const k = Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) / k * d, p[1] + (a[1] + b[1]) / k * d]; });
  };
})();
