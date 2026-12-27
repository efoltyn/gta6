/* ============================================================
   city/facades/townfronts.js: the shop buildings a small town puts up out of
   what is round it, and the street parts every town front shares.

     alpine     stone or lime-washed ground storey, boards or logs over it, a
                low gable with its end to the street, eaves out over a carved
                balcony, snow on the roof where the town has snow
     harbour    "tin" net loft (ribbed iron, a hoist over the loft door),
                "shingle" (grey cedar, white boards), "gallery" (a painted
                frame house with a gallery on both floors under a hip roof)
     pueblo     mud plaster: battered corners, soft stepped parapets, roof beam
                ends, spouts, a portal on round posts with corbel blocks
     seafront   poured concrete and glass: slab edges past the wall, fins,
                pierced block screens, a thin canopy

   Brick, stone, painted and false-fronted streets are facades/mainstreet.js,
   which uses the parts here too.

   THE PARTS (CBZ.TOWN_PARTS), each given a house_parts.js builder H:
     gable(H, o)   a pitched roof of two plain slabs (ctx.beam), not courses:
                   sheet iron and shakes read flat from a street. Its slab lies
                   over the shell's parapet and coping, so it starts there.
     walk(H, o)    the covered walk before a shop: deck, posts (solid), beam,
                   roof; `gallery` puts a railed floor on it.
     sign(H, o)    a painted board for the name.

   THE FRONT IS THE GRAMMAR'S. A shop's glass, door and header band belong to
   the shell; buildings.js keeps everything out of forty metres before them
   unless the spec says `front: true`: then only the glass itself is kept, and
   what is built here leaves the door and the panes open on its own.

   spec (src/frontier/towns.js fronts() writes it; every field has a default
   from the position hash, so a style also stands alone):
     front     true: see above
     upper trim roof frame accent   colours; the shell's own is ctx.color
     variant   which building of the family
     snow      true
     walk      { d: depth, kind } or absent
     sign      { bg, fg, face }
     side      metres free beside the shell: eaves stay inside it
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade || !CBZ.HOUSE_PARTS) return;
  const HP = CBZ.HOUSE_PARTS, shade = HP.shade, TP = CBZ.TOWN_PARTS = {};
  const DARK = 0x3a2c20, IRON = 0x2f3236, SNOW = 0xe9eef2;

  // ---- the name, painted on boards ------------------------------------------
  const FACES = { serif: "700 %px Georgia, 'Times New Roman', serif", slab: "900 %px Rockwell, 'Courier New', Georgia, serif",
    plain: "700 %px 'Helvetica Neue', Helvetica, Arial, sans-serif", thin: "300 %px 'Helvetica Neue', Helvetica, Arial, sans-serif", script: "italic 700 %px Georgia, 'Times New Roman', serif" };
  const css = function (n) { return "#" + ("000000" + (n >>> 0).toString(16)).slice(-6); };
  const signs = new Map();
  /* One small picture a shop, in the town's own lettering. Lit a little by
     itself: the board has to be read at night without a lamp of its own. */
  CBZ.paintedSignMat = function (name, P, aspect) {
    const text = String(name || "").toUpperCase(), a = Math.max(2, Math.min(12, Math.round(aspect * 2) / 2)), key = text + "|" + P.bg + "|" + P.fg + "|" + P.face + "|" + a;
    let m = signs.get(key);
    if (m) return m;
    const THREE = window.THREE, phone = CBZ.deviceClass === "phone", W = phone ? 256 : 512, h = Math.max(32, Math.round(W / a / 4) * 4);
    const paint = function (x) {
      x.fillStyle = css(P.bg); x.fillRect(0, 0, W, h);
      x.globalAlpha = 0.07; x.fillStyle = "#000";                                     // the joints of the boards, and years of rain
      for (let y = 1; y < 4; y++) x.fillRect(0, h * y / 4, W, Math.max(1, h / 60));
      let s = text.length * 7919 + 13; const r = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
      for (let i = 0; i < 26; i++) x.fillRect(r() * W, r() * h * 0.5, 1 + r() * W * 0.006, h * (0.2 + r() * 0.6));
      x.globalAlpha = 1; x.strokeStyle = css(P.fg); x.lineWidth = Math.max(1.5, h * 0.03);
      if (P.face !== "thin") x.strokeRect(h * 0.07, h * 0.07, W - h * 0.14, h * 0.86);
      let q = h * 0.66; const f = FACES[P.face] || FACES.serif;
      do { x.font = f.replace("%", Math.round(q)); q -= 2; } while (x.measureText(text).width > W - h * 0.5 && q > 8);
      x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = css(P.fg); x.fillText(text, W / 2, h * 0.53);
    };
    let t;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(W, h, paint, { name: "town-sign" });
    else { const c = document.createElement("canvas"); c.width = W; c.height = h; paint(c.getContext("2d")); t = new THREE.CanvasTexture(c); }
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    m = new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.name = "town-sign"; signs.set(key, m);
    return m;
  };
  /* o: y0 y1 w (width) at (out from the wall, the board's back) paint {bg,fg,face}
     awn (false: the shop hangs no canvas) legs (it stands on two posts from this height) hung (it hangs on two chains
     from this height) */
  TP.sign = function (H, o) {
    const f = H.df, n = o.at + 0.09, W = Math.min(o.w, f.span - 0.5), P = o.paint;
    H.fb(f, -W / 2 - 0.07, W / 2 + 0.07, o.y0 - 0.07, o.y1 + 0.07, o.at, n, P.edge != null ? P.edge : P.fg);
    const E = P.edge != null ? P.edge : P.fg;
    if (o.legs != null) for (const s of [-1, 1]) H.fb(f, s * W * 0.36 - 0.05, s * W * 0.36 + 0.05, o.legs, o.y0, o.at - 0.06, o.at + 0.02, E);
    if (o.hung != null) for (const s of [-1, 1]) { H.fb(f, s * W * 0.4 - 0.012, s * W * 0.4 + 0.012, o.y1 + 0.05, o.hung, o.at + 0.03, o.at + 0.054, IRON); H.fb(f, s * W * 0.4 - 0.04, s * W * 0.4 + 0.04, o.y1 + 0.05, o.y1 + 0.09, o.at + 0.01, o.at + 0.075, IRON); }
    H.F.signPanel(H.ctx, f, (o.y0 + o.y1) / 2, o.y1 - o.y0 + 0.08, W, n - 0.035);
    Object.assign(H.ctx.__sign, { paint: P, awn: o.awn });
  };

  // ---- a plain slab, edge to edge across face f, from (n0, y0) out to (n1, y1): heights are its top's
  // (mat: what it is covered with, a material of facades/house_skin.js)
  TP.lean = function (H, f, t0, t1, n0, y0, n1, y1, th, col, mat) {
    if (mat) { const P = function (t, n, y) { return H.at(f, t, y + 0.008, n); }; H.cover([P(t0, n0, y0), P(t1, n0, y0), P(t1, n1, y1), P(t0, n1, y1)], f.horiz ? [0, 1, f.out * (y0 - y1) / (n1 - n0)] : [f.out * (y0 - y1) / (n1 - n0), 1, 0], mat, col, { bare: true }); }
    if (!H.ctx.beam) return;
    const c = th / 2 * Math.hypot(1, (y1 - y0) / (n1 - n0)), a = H.pt(f, (t0 + t1) / 2, n0), b = H.pt(f, (t0 + t1) / 2, n1);
    H.ctx.beam(a.x, y0 - c, a.z, b.x, y1 - c, b.z, th, t1 - t0, f.horiz ? 1 : 0, f.horiz ? 0 : 1, col);
  };

  /* A GABLE. o: ridge "in" (runs back from the street) | "along"
     pitch, front, back, side (how far the roof stands past those walls; front
     may be negative: it begins behind a false front), roof, wall (the gable
     ends), trim (barge boards, fascia), proj (the wall skin's), ribs (a seam
     every so many metres), snow, tails (rafter ends' colour), t0 (a cross
     gable: { t, w, dep, y } on the street face instead of the whole roof),
     mat (what the slopes are covered with), wmat (and the ends) */
  TP.gable = function (H, o) {
    const ctx = H.ctx, df = H.df, inn = o.ridge !== "along", X = inn ? !df.horiz : df.horiz;      // X: the ridge runs along x
    const Q = o.t0, A = (X ? H.W : H.D) / 2, C = Q ? Q.w / 2 : (X ? H.D : H.W) / 2, vc = Q ? Q.t : 0, p = o.pitch, th = 0.16, tv = th * Math.hypot(1, p);
    const y0 = Q ? Q.y + tv : H.rTop + H.PP + 0.14, side = o.side || 0, fr = inn ? df.out : 0;
    let u0 = -A - (inn ? (fr < 0 ? o.front : o.back) : side), u1 = A + (inn ? (fr > 0 ? o.front : o.back) : side);
    if (Q) { if (fr > 0) u0 = A - Q.dep; else u1 = -A + Q.dep; }
    const ev = inn ? [side, side] : (df.out > 0 ? [o.back, o.front] : [o.front, o.back]);          // eaves at -v and +v
    if (Q) ev[0] = ev[1] = o.side;
    const yR = y0 + p * (C + 0.08), top = function (v) { return yR - p * v; };
    const put = function (a, b, c, d, e, f, col) { if (X) H.ab(a, b, e, f, vc + c, vc + d, col); else H.ab(vc + c, vc + d, e, f, a, b, col); };
    const plank = function (ua, ub, s, va, vb, up, thick, col) {
      if (!ctx.beam) return;
      const u = (ua + ub) / 2, ya = top(va) + up, yb = top(vb) + up, v0 = vc + s * va, v1 = vc + s * vb;
      if (X) ctx.beam(u, ya, v0, u, yb, v1, thick, ub - ua, 1, 0, col); else ctx.beam(v0, ya, u, v1, yb, u, thick, ub - ua, 0, 1, col);
    };
    for (const s of [-1, 1]) {
      const e = C + ev[s < 0 ? 0 : 1];
      plank(u0, u1, s, -0.05, e, -tv / 2, th, o.roof);
      if (o.snow) plank(u0 + 0.12, u1 - 0.12, s, 0, e - 0.35, 0.05, 0.1, SNOW);
      if (o.mat) { const V = function (u, v) { const y = top(v) + 0.008, w = vc + s * v; return X ? [u, y, w] : [w, y, u]; }, v0 = o.snow ? e - 0.35 : 0; H.cover([V(u0, v0), V(u1, v0), V(u1, e), V(u0, e)], X ? [0, 1, s * p] : [s * p, 1, 0], o.mat, o.roof, { bare: true, wear: Math.min(H.wear, o.mat === "shake" ? 1 : 3) }); }
      if (o.trim != null) {
        const y = top(e) - tv, a = s * e, b = a + s * 0.05;
        put(u0, u1, Math.min(a, b), Math.max(a, b), y - 0.06, y + tv, o.trim);
        for (const g of [0, 1]) if (!(Q && (g ? fr < 0 : fr > 0)) && (g ? u1 > A : u0 < -A)) { const u = g ? u1 : u0 - 0.05; plank(u, u + 0.05, s, -0.03, e, -tv / 2 - 0.05, 0.3, o.trim); }
      }
      if (o.ribs && !(o.mat && H.free) && !ctx.lite && !o.snow) for (let u = u0 + o.ribs * 0.5; u < u1 - 0.1; u += o.ribs) plank(u - 0.025, u + 0.025, s, 0, e, 0.015, 0.05, o.rib != null ? o.rib : o.roof);
      if (o.tails != null && !ctx.lite && ev[s < 0 ? 0 : 1] > 0.35) for (let u = -A + 0.3; u < A; u += 1.5) plank(u - 0.06, u + 0.06, s, C - 0.1, e - 0.06, -tv - 0.07, 0.13, o.tails);
    }
    put(u0 - 0.02, u1 + 0.02, -0.17, 0.17, yR - 0.05, yR + (o.snow ? 0.13 : 0.06), o.snow ? SNOW : o.trim != null ? o.trim : o.roof);
    // the ends: courses as wide as the slope is at their foot, their corners inside the slab
    const lo = y0 - tv, h = Math.min(0.16, tv - 0.02), P = o.proj || 0.1;
    for (const g of [0, 1]) {
      if (Q && (g ? fr < 0 : fr > 0)) continue;
      if (g ? u1 < A - 0.05 : u0 > -A + 0.05) continue;
      const a = g ? A - (Q ? 0.05 : 0.3) : -A - P, b = g ? A + P : -A + (Q ? 0.05 : 0.3);
      const flat = H.free && o.wmat, g0 = lo - (Q ? 0 : 0.02);
      if (flat) {                                                // one covered face, and what the host measures its roof by
        const e = g ? b : a, n = g ? 1 : -1, w0 = Math.min(C + P, (yR - tv - g0) / p + 0.02), yw = yR - tv - p * (w0 - 0.02), V = function (v, y) { return X ? [e, y, vc + v] : [vc + v, y, e]; };
        H.cover([V(-w0, g0), V(w0, g0), V(w0, yw), V(0, yR - 0.05), V(-w0, yw)], X ? [n, 0, 0] : [0, 0, n], o.wmat, o.wall, { at: [0, 0, 0] });
      }
      for (let y = g0; y < yR - tv - 0.02; y += h) {
        const w = Math.min(C + P, (yR - tv - y) / p + 0.02), y2 = Math.min(y + h, yR - 0.04); if (w <= 0.05) continue;
        if (!flat) put(a, b, -w, w, y, y2, o.wall); else ctx.crown.boxes.push(X ? [a, b, y, y2, vc - w, vc + w] : [vc - w, vc + w, y, y2, a, b]);
      }
    }
    return { ridge: yR, at: top, eave: function (s) { return top(C + ev[s < 0 ? 0 : 1]) - tv; }, foot: lo };
  };

  /* THE COVERED WALK. o: d (how far out), y (the beam's underside), kind
     "shed" | "flat" | "gallery" | "arcade", post, bay, roof, trim, deck, round
     (log posts), rail (colour), ribs, corbel (block on each post), mat (what
     its roof is covered with), t0 t1. Returns { top: where the roof meets the wall, edge: the height of
     the front edge, d }. Nothing stands in the way in to the door. */
  TP.walk = function (H, o) {
    const f = H.df, d = o.d, t0 = o.t0 != null ? o.t0 : -f.span / 2, t1 = o.t1 != null ? o.t1 : f.span / 2, y = o.y || 2.72, pw = o.post || 0.16, lite = H.ctx.lite;
    if (o.deck != null) { H.fb(f, t0, t1, -0.3, 0.1, 0.12, d, o.deck); if (o.kind !== "arcade") H.cover([H.at(f, t0, 0.108, 0.12), H.at(f, t1, 0.108, 0.12), H.at(f, t1, 0.108, d), H.at(f, t0, 0.108, d)], [0, 1, 0], "plank", o.deck, { bare: true }); H.platF(f, t0, t1, 0, d, 0.1); }
    const n = Math.max(2, Math.round((t1 - t0) / (o.bay || 3))), po = d - pw / 2 - 0.05, ts = [], clr = H.doorW / 2 + 0.4 + pw / 2;
    for (let i = 0; i <= n; i++) { let t = t0 + pw / 2 + 0.03 + (t1 - t0 - pw - 0.06) * i / n; if (Math.abs(t) < clr) { if (i === n / 2) { ts.push(-clr, clr); } continue; } ts.push(t); }
    const floors = o.kind === "gallery" ? Math.min(2, H.ST) : 1, beam = o.beam || 0.24;
    if (o.kind === "arcade") {
      const th = Math.max(0.5, pw);
      const P = ts.map(function (t) { return Math.max(t0 + th / 2, Math.min(t1 - th / 2, t)); });
      for (const t of P) {
        H.fb(f, t - th / 2, t + th / 2, 0, y, d - th, d, o.trim); H.solidF(f, t - th / 2, t + th / 2, 0, y, d - th, d);
        H.fb(f, t - th / 2 - 0.06, t + th / 2 + 0.06, 0, 0.5, d - th - 0.05, d + 0.06, o.roof); H.fb(f, t - th / 2 - 0.05, t + th / 2 + 0.05, y - 0.7, y - 0.55, d - th - 0.05, d + 0.05, o.roof);
      }
      for (let i = 0; i + 1 < P.length; i++) {                                        // the arches: haunches stepping up to a flat crown
        const a = P[i] + th / 2, b = P[i + 1] - th / 2, w = b - a; if (w < 0.7) continue;
        const k = lite ? 3 : 5, rise = Math.min(0.55, w * 0.22);
        for (let j = 0; j < k; j++) { const u = (j + 1) / k, in0 = w / 2 * (1 - Math.sqrt(Math.max(0, 1 - u * u))); H.fb(f, a, a + in0, y - 0.55 + rise * j / k, y - 0.55 + rise * (j + 1) / k, d - th + 0.02, d - 0.02, o.trim); H.fb(f, b - in0, b, y - 0.55 + rise * j / k, y - 0.55 + rise * (j + 1) / k, d - th + 0.02, d - 0.02, o.trim); }
      }
      H.fb(f, t0, t1, y, y + 0.5, d - th, d, o.trim); H.fb(f, t0, t1, y + 0.16, y + 0.3, 0.12, d - th, o.trim);
      H.fb(f, t0 - 0.05, t1 + 0.05, y + 0.5, y + 0.64, 0, d + 0.08, o.roof);
      if (o.rail != null) for (let t = t0 + 0.1; t < t1 - 0.05; t += lite ? 0.8 : 0.4) H.fb(f, t - 0.06, t + 0.06, y + 0.64, y + 1.25, d - 0.2, d - 0.06, o.rail);
      if (o.rail != null) H.fb(f, t0, t1, y + 1.25, y + 1.36, d - 0.25, d, o.roof);
      return { top: y + 0.64, d: d, band: [y + 0.04, y + 0.46] };
    }
    for (let k = 0; k < floors; k++) {
      const b0 = k ? H.FH + 0.12 : o.deck != null ? 0.1 : 0, b1 = k ? H.rTop - 0.42 : y;
      for (const t of ts) {
        if (o.round && H.ctx.column) { const q = H.pt(f, t, po); H.ctx.column(q.x, b0, q.z, pw / 2, b1 - b0, o.trim, lite ? 7 : 9); }
        else { H.fb(f, t - pw / 2, t + pw / 2, b0, b1, po - pw / 2, po + pw / 2, o.trim); if (!lite) H.fb(f, t - pw / 2 - 0.035, t + pw / 2 + 0.035, b0, b0 + 0.2, po - pw / 2 - 0.035, po + pw / 2 + 0.035, o.trim); }
        if (o.corbel) for (const [q, a, b] of [[0.2, 0.34, 0.17], [0, 0.5, 0.17]]) H.fb(f, t - b - a / 2, t + b + a / 2, b1 - 0.17 - q * 0.85, b1 - q * 0.85, po - 0.1, po + 0.1, o.trim);
        else if (!lite && H.ctx.beam) for (const s of [-1, 1]) { const a = H.pt(f, t + s * pw * 0.4, po), c = H.pt(f, t + s * 0.52, po); if (Math.abs(t + s * 0.52) < t1) H.ctx.beam(a.x, b1 - 0.52, a.z, c.x, b1 + 0.02, c.z, 0.08, 0.07, f.horiz ? 0 : 1, f.horiz ? 1 : 0, o.trim); }
        if (!k) H.solidF(f, t - pw / 2, t + pw / 2, 0, y, po - pw / 2, po + pw / 2); else H.solidF(f, t - pw / 2, t + pw / 2, b0, b1, po - pw / 2, po + pw / 2);
      }
      H.fb(f, t0, t1, b1, b1 + beam, po - 0.08, po + 0.08, o.trim);
    }
    const dec = function (yy, col) { H.fb(f, t0 - 0.02, t1 + 0.02, yy, yy + 0.14, 0, d + 0.06, col); };
    if (o.kind === "gallery" && H.ST >= 2) {
      const fl = H.FH - 0.02; H.fb(f, t0, t1, y + beam, fl, po - 0.06, po + 0.06, o.trim); dec(fl, o.trim);
      TP.rail(H, f, t0 + 0.05, t1 - 0.05, po, fl + 0.14, o.rail != null ? o.rail : o.trim, o.fret);
      for (const t of [t0 + 0.1, t1 - 0.1]) H.fb(f, t - 0.04, t + 0.04, fl + 0.14, fl + 1.1, 0.12, po, o.rail != null ? o.rail : o.trim);
    }
    const yb = (floors === 2 ? H.rTop - 0.42 : y) + beam;
    if (o.kind === "flat") {
      dec(yb, o.roof);
      if (o.rail != null) TP.rail(H, f, t0 + 0.05, t1 - 0.05, po, yb + 0.14, o.rail, o.fret);
      return { top: yb + 0.14, d: d, band: [yb + 0.17, yb + 0.69] };
    }
    const rise = o.rise != null ? o.rise : d * 0.24, out = d + 0.1, ov = o.over != null ? o.over : 0.1;
    TP.lean(H, f, t0 - ov, t1 + ov, 0.02, yb + 0.12 + rise, out, yb + 0.12, 0.08, o.roof, o.mat);
    if (o.snow) TP.lean(H, f, t0 - ov + 0.06, t1 + ov - 0.06, 0.12, yb + 0.2 + rise, out - 0.2, yb + 0.23, 0.08, SNOW);
    else if (o.ribs && !(o.mat && H.free) && !lite) for (let t = t0 + 0.2; t < t1; t += o.ribs) TP.lean(H, f, t - 0.025, t + 0.025, 0.04, yb + 0.15 + rise, out, yb + 0.15, 0.04, o.roof);
    if (!lite) for (let t = t0 + 0.4; t < t1; t += 1.5) TP.lean(H, f, t - 0.05, t + 0.05, 0.05, yb + 0.05 + rise, out - 0.08, yb + 0.04, 0.12, o.trim);
    // (under: the beam a board for the name hangs from; bay: what is clear between the braces before the door)
    return { top: yb + 0.15 + rise, d: d, under: y, bay: 2 * Math.min.apply(null, ts.map(Math.abs)) - 1.2, roof: yb + 0.16, band: floors === 2 ? [y + 0.03, y + 0.55] : null };
  };
  /* THE NAME ON A COVERED WALK: on the band a gallery, an arcade or a flat roof has for it (W.band). A shed roof has none:
     the board stands over it on two posts, or hangs under the beam on chains (o.hang) where the bay before the door holds it, never astride its edge. */
  TP.walkSign = function (H, W, o) {
    const g = W.band ? { y0: W.band[0], y1: W.band[1], at: W.d - 0.02 } : o.hang && W.bay > 2.2 ? { y0: W.under - 0.5, y1: W.under - 0.12, w: Math.min(o.w, W.bay, 3.4), at: W.d - 0.36, hung: W.under + 0.02 }
      : { y0: W.roof + 0.2, y1: W.roof + 0.74, at: W.d - 0.16, legs: W.roof - 0.1 };
    TP.sign(H, Object.assign({}, o, g, { awn: false }));
  };
  // a balustrade along f at n out: a rail, a foot rail, and between them sticks or cut boards
  TP.rail = function (H, f, a, b, n, y, col, fret) {
    H.fb(f, a, b, y + 0.9, y + 0.98, n - 0.05, n + 0.05, col); H.fb(f, a, b, y + 0.08, y + 0.14, n - 0.03, n + 0.03, col);
    const w = fret ? 0.17 : 0.045, s = H.ctx.lite ? (fret ? 0.5 : 0.36) : fret ? 0.29 : 0.2, k = Math.max(1, Math.round((b - a) / s));
    for (let i = 0; i <= k; i++) { const t = a + w / 2 + (b - a - w) * i / k; H.fb(f, t - w / 2, t + w / 2, y + 0.14, y + 0.9, n - 0.02, n + 0.02, col); }
    H.solidF(f, a, b, y, y + 0.98, n - 0.05, n + 0.05);
  };
  // boards or logs or ribbed iron over a skin: thin lines of a darker colour, clear of the holes
  TP.lines = function (H, f, y0, y1, holes, dir, pitch, wid, proj, col, o) {
    if (H.ctx.lite) pitch *= 2;
    if (dir === "h") { H.courses(f, y0, y1, holes, pitch, wid, proj, col, o); return; }
    const L = f.span / 2 - 0.1;
    for (let t = -L + pitch / 2; t < L; t += pitch) {
      const cut = []; for (const h of holes) if (h.s === f.s && t + wid > h.t0 - 0.12 && t - wid < h.t1 + 0.12) cut.push([h.y0 - 0.14, h.y1 + 0.2]);
      for (const r of HP.spans(y0, y1, cut)) H.fb(f, t - wid / 2, t + wid / 2, r[0], r[1], proj - 0.02, proj, col);
    }
  };

  // ---- what the four families have in common -------------------------------------
  // the skins, the windows of every storey above and beside the shop, the corner
  // piers of the shop front, the board for the name
  function body(ctx, F, S) {
    const H = HP.begin(ctx, F), P = S.proj || 0.1;
    if (S.wear != null) H.wear = S.wear;
    const holes = [], df = H.df, half = df.span / 2;
    for (const f of H.faces) for (let k = 0; k < H.ST; k++) {
      if (f === df && k === 0) continue;
      const g = k === 0 ? { w: 1.0, sill: 1.2, head: 2.35 } : S.win;
      const row = H.row(f, k, Object.assign({ per: 3.4, min: 1, max: 6 }, g, f === df ? S.frontWin : null));
      for (const w of row) holes.push(w);
    }
    const up = H.FH + 0.02, top = S.top != null ? S.top : H.rTop + H.PP + 0.1;
    for (const f of H.faces) {
      if (f !== df) H.skin(f, 0, up, holes, S.base, P, { mat: S.bmat, at: 0, eave: false });
      else H.skin(f, 0, up, [], S.base, 0.003, { mat: S.bmat, cover: true, at: 0, t0: -half + 0.5, t1: half - 0.5, foot: true, eave: false });      // (the shell's own wall, round the shop's glass)
      H.skin(f, up, top, holes, S.upper, P, { mat: S.umat, at: 0, eave: false });
    }
    // the piers at the corners of the shop front, and the wall over its glass
    for (const s of [-1, 1]) { const a = s < 0 ? -half - P : half - 0.52, b = s < 0 ? -half + 0.52 : half + P; H.fb(df, a, b, 0, up, 0, P + 0.03, S.base); H.skin(df, 0, up, [], S.base, P + 0.03, { mat: S.bmat, cover: true, at: 0, t0: a, t1: b, foot: true, eave: false }); }
    H.holes = holes; H.up = up; H.P = P; H.top = top; H.half = half;
    H.dress = function (o) { for (const w of holes) if (!o.only || o.only(w)) H.trim(w, Object.assign({ skin: P }, o)); };
    return H;
  }
  const get = function (spec, k, d) { return spec && spec[k] != null ? spec[k] : d; };
  const choose = function (ctx, salt, list) { return list[Math.min(list.length - 1, (ctx.hash(salt) * list.length) | 0)]; };
  const paintOf = function (ctx, spec, list) { return get(spec, "sign", null) || (function (p) { return { bg: p[0], fg: p[1], face: p[2] }; })(choose(ctx, 0x5f1, list)); };
  // ============================================================
  //  ALPINE
  // ============================================================
  CBZ.registerFacade("alpine", {
    label: "Mountain shop", structure: "timber", crownsRoof: true, ownDoor: true, maxStoreys: 3, window: "house",
    build: function (ctx, F, spec) {
      const V = get(spec, "variant", choose(ctx, 0x601, ["chalet", "lodge", "log"])), side = get(spec, "side", 0.7), lite = ctx.lite;
      const base = ctx.color, upper = get(spec, "upper", choose(ctx, 0x602, [0x6a4226, 0x8a5a30, 0x4e3422, 0x7a4e2c])), TRIM = get(spec, "trim", V === "chalet" ? 0xb07a42 : 0x3d2a1c);
      const roof = get(spec, "roof", choose(ctx, 0x603, [0x4a4640, 0x5a4636, 0x3f4a48])), snow = !!get(spec, "snow", false), acc = get(spec, "accent", choose(ctx, 0x604, [0x8e2f26, 0x2f5a44, 0x2c4a6a])), W = get(spec, "walk", null);
      const along = V === "lodge";
      const UMAT = V === "chalet" ? "batten" : V === "log" ? "paint" : ctx.hash(0x607) < 0.5 ? "lap" : "plank";
      const H = body(ctx, F, { base: base, upper: upper, bmat: V === "chalet" ? "stucco" : "stone", umat: UMAT, wear: get(spec, "wear", 1), win: { w: 1.15, sill: 0.95, head: 2.3 }, frontWin: { per: 3, w: 1.3, sill: 0.62, head: 2.45 } });
      const df = H.df, up = H.up, half = H.half;
      F.windowFrame(ctx, V === "log" ? 0x2f4a3c : 0xe8e2d2);
      for (const f of H.faces) { if (f === df) for (const s of [-1, 1]) for (let y = 0.05, r = 0; y < up - 0.3; y += 0.36, r++) H.fb(df, s < 0 ? -half - 0.12 : half - (r % 2 ? 0.4 : 0.55), s < 0 ? -half + (r % 2 ? 0.4 : 0.55) : half + 0.12, y, y + 0.31, H.P, H.P + 0.06, shade(base, r % 2 ? 0.88 : 1.07)); }
      // logs lie on one another and cross at the corners
      if (V === "log") for (const f of H.faces) TP.lines(H, f, up + 0.1, H.rTop + H.PP - 0.05, H.holes, "h", 0.3, 0.07, H.P + 0.02, shade(upper, 0.62));
      if (V === "log" && !lite) for (const f of [H.faces[0], H.faces[1]]) for (const s of [-1, 1]) for (let y = up + 0.15; y < H.rTop; y += 0.6) H.fb(f, s < 0 ? -f.span / 2 - 0.3 : f.span / 2 - 0.1, s < 0 ? -f.span / 2 + 0.1 : f.span / 2 + 0.3, y, y + 0.24, -0.12, 0.13, TRIM);
      if (V !== "log") H.cornerBoards(up, H.rTop + H.PP - 0.06, 0.26, H.P + 0.04, TRIM);
      H.belt(up - 0.16, up + 0.12, H.holes, H.P + 0.09, TRIM);
      H.dress({ cw: 0.12, cp: 0.03, col: TRIM, sill: { h: 0.08, proj: 0.1 }, shut: V === "chalet" ? { col: acc, w: 0.3 } : null, shutClip: function (a, b) { return a > -H.D / 2 && b < H.D / 2; }, only: function (w) { return w.k > 0 || w.s !== df.s; } });
      const eF = Math.max(0.7, Math.min(1.25, get(spec, "reach", 1.2))), R = TP.gable(H, { ridge: along ? "along" : "in", pitch: V === "chalet" ? 0.42 : 0.62, front: eF, back: 0.45, side: Math.min(side - 0.08, 0.9), roof: roof, wall: V === "lodge" ? upper : shade(upper, 0.94), trim: TRIM, proj: H.P, mat: V === "log" ? "shake" : "seam", wmat: V === "log" ? "shake" : UMAT, tails: TRIM, snow: snow });
      // the balcony: a floor on brackets, cut boards, flowers over the rail
      const bd = W ? W.d : Math.min(1.1, eF);
      let WK = null;
      if (W) WK = TP.walk(H, { d: W.d, y: 2.7, kind: H.ST > 1 ? "gallery" : "shed", post: 0.2, bay: 3.4, trim: TRIM, roof: roof, mat: V === "log" ? "shake" : "seam", deck: 0x6b5138, rail: V === "chalet" ? shade(TRIM, 1.12) : TRIM, fret: V === "chalet", snow: snow });
      const sw = Math.min(5.4, half * 1.4);
      if (!W && H.ST > 1) {
        const fl = up + 0.1; H.fb(df, -half + 0.3, half - 0.3, fl - 0.14, fl, 0, bd, TRIM);
        TP.rail(H, df, -half + 0.35, half - 0.35, bd - 0.07, fl, V === "chalet" ? shade(TRIM, 1.12) : TRIM, V !== "log");
        for (const s of [-1, 1]) { H.fb(df, s * (half - 0.35) - 0.04, s * (half - 0.35) + 0.04, fl, fl + 0.98, 0.1, bd - 0.05, TRIM); }
        if (ctx.beam) for (let t = -half + 0.7; t <= half - 0.6; t += (2 * half - 1.4) / Math.max(2, Math.round(half * 2 / 3.4))) { if (Math.abs(t) < sw / 2 + 0.25) continue; const a = H.pt(df, t, 0.13), b = H.pt(df, t, bd - 0.2); ctx.beam(a.x, fl - 0.75, a.z, b.x, fl - 0.16, b.z, 0.12, 0.12, df.horiz ? 1 : 0, df.horiz ? 0 : 1, TRIM); }
        H.platF(df, -half + 0.3, half - 0.3, 0, bd, fl);
      }
      if (H.ST > 1 && V === "chalet") for (const w of H.holes) if (w.s === df.s && w.k === 1) { const n = bd + 0.02; H.fb(df, w.t0 - 0.1, w.t1 + 0.1, up + 0.78, up + 1.0, n - 0.02, n + 0.2, DARK); H.fb(df, w.t0 - 0.06, w.t1 + 0.06, up + 1.0, up + 1.14, n, n + 0.18, acc); }
      // a truss in the gable, under the overhang
      const yk = R.ridge, fr = R.foot;
      if (!along && ctx.beam && !lite) {
        const n = eF - 0.12, tie = Math.min(half - 0.5, (yk - fr - 0.4) * 1.1);
        H.fb(df, -tie, tie, yk - 0.45 - tie * (V === "chalet" ? 0.42 : 0.62), yk - 0.25 - tie * (V === "chalet" ? 0.42 : 0.62), n - 0.08, n + 0.08, TRIM); H.fb(df, -0.09, 0.09, yk - 0.4 - tie * (V === "chalet" ? 0.42 : 0.62), yk - 0.3, n - 0.07, n + 0.07, TRIM);
      }
      // the name: on the gable, or on the front edge of the walk
      const paint = paintOf(ctx, spec, [[0x5a3a22, 0xf0e2bc, "serif"], [0x2f4a3c, 0xf0e2bc, "serif"], [0x7a2a22, 0xf4ead0, "slab"], [0xe8dcc0, 0x4a2a1a, "serif"]]);
      if (W) TP.walkSign(H, WK, { w: Math.min(5.2, half * 1.2), paint: paint, hang: true });
      else TP.sign(H, { y0: H.FH - 0.74, y1: H.FH - 0.18, w: sw, at: 0.13, paint: paint, awn: false });
      // a chimney of the ground storey's stone
      const cs = H.sign(0x606), cf = H.faces.filter(function (f) { return f !== df && f.s !== (df.s ^ 1); })[cs < 0 ? 0 : 1], ct = -df.out * cf.span * 0.22;
      H.clad(cf, ct - 0.45, ct + 0.45, along ? H.rTop : H.rTop - 0.2, Math.min(yk + 0.5, H.rTop + 3.4), -1.5, -0.7, "stone", shade(base, 0.9)); H.fb(cf, ct - 0.52, ct + 0.52, Math.min(yk + 0.5, H.rTop + 3.4), Math.min(yk + 0.5, H.rTop + 3.4) + 0.14, -1.57, -0.63, snow ? SNOW : shade(base, 0.8));
      H.publish({ body: upper, trim: TRIM, roof: roof });
    },
  });

  // ============================================================
  //  HARBOUR
  // ============================================================
  CBZ.registerFacade("harbour", {
    label: "Harbour shop", structure: "timber", crownsRoof: true, ownDoor: true, maxStoreys: 3, window: "house",
    build: function (ctx, F, spec) {
      const V = get(spec, "variant", choose(ctx, 0x611, ["tin", "shingle", "gallery"])), side = get(spec, "side", 0.7), lite = ctx.lite, W = get(spec, "walk", V === "gallery" ? { d: 1.7 } : null);
      const wall = ctx.color, TRIM = get(spec, "trim", V === "tin" ? 0x4a5258 : 0xe9e7de), roof = get(spec, "roof", choose(ctx, 0x612, V === "tin" ? [0x7d6a5c, 0x8f9698, 0x6a4a3a] : [0x5a6066, 0x8f9698, 0x7a4438])), upper = get(spec, "upper", wall), acc = get(spec, "accent", choose(ctx, 0x613, [0x2f5f7a, 0x9c3b30, 0x2f6a5a, 0xc99a3a]));
      const paint = paintOf(ctx, spec, [[0xe9e4d4, 0x1f3f5a, "slab"], [0x1f3f5a, 0xf0ead8, "slab"], [0x9c3b30, 0xf4ead4, "plain"], [0xe0c878, 0x2a2a2a, "slab"]]);
      const hip = V === "gallery" ? get(spec, "form", "hip") : get(spec, "form", "gable");
      const WMAT = V === "tin" ? "corrugated" : V === "shingle" ? "shake" : "lap", RMAT = V === "tin" ? "corrugated" : V === "gallery" ? "seam" : ctx.hash(0x614) < 0.5 ? "shake" : "seam";
      const H = body(ctx, F, { base: wall, upper: upper, bmat: WMAT, umat: WMAT, wear: V === "shingle" ? Math.min(1, get(spec, "wear", 1)) : get(spec, "wear", V === "tin" ? 2 : 1),      // (bare cedar has no paint to lose)
         win: V === "tin" ? { per: 4.6, w: 1.7, sill: 1.1, head: 2.3 } : { per: 3, w: 1.05, sill: 0.8, head: 2.45 }, frontWin: V === "gallery" ? { sill: 0.62, w: 1.15, head: 2.6 } : null });
      const df = H.df, up = H.up, half = H.half, P = H.P;
      F.windowFrame(ctx, V === "tin" ? 0x3a4248 : 0xf0eee6);
      if (V === "tin") for (let s = 0; s < 4; s++) F.windowStyle(ctx, s, "*", "loft");
      const lo = V === "tin" ? 0.7 : 0.42;
      // the foot: tarred where the spray gets it
      for (const f of H.faces) if (f !== df) H.fb(f, -f.span / 2 - (f.horiz ? P + 0.03 : 0), f.span / 2 + (f.horiz ? P + 0.03 : 0), 0, lo, 0, P + 0.03, V === "tin" ? 0x2c2b2a : shade(wall, 0.6));
      if (V !== "tin") H.cornerBoards(lo, H.rTop + H.PP - 0.06, 0.2, P + 0.035, TRIM);
      H.dress(V === "tin" ? { cw: 0.1, cp: 0.035, col: TRIM, sill: { h: 0.06, proj: 0.07 } } : { cw: 0.12, cp: 0.04, col: TRIM, head: "cap", sill: { h: 0.07, proj: 0.09 }, shut: V === "gallery" ? { col: acc, w: 0.46, louvre: !lite } : null, shutClip: function (a, b) { return a > -half + 0.1 && b < half - 0.1; } });
      H.fb(df, -half - 0.02, half + 0.02, up + 0.02, up + 0.26, 0, P + 0.07, TRIM);
      const eS = Math.min(side - 0.08, 0.55);
      let R = null;
      if (hip === "hip") R = H.roof({ kind: "hip", axis: H.W > H.D ? "x" : "z", base: H.eaveBase(0.5, Math.max(0.2, eS)), pitch: 0.5, step: 0.17, eave: Math.max(0.2, eS), roof: roof, roof2: shade(roof, 0.93), fascia: TRIM, ridge: TRIM, soffit: TRIM });
      else R = TP.gable(H, { ridge: get(spec, "ridge", V === "shingle" ? "along" : "in"), pitch: V === "tin" ? 0.45 : 0.8, front: 0.5, back: 0.3, side: eS, roof: roof, wall: upper, trim: TRIM, proj: P, mat: RMAT, wmat: WMAT });
      const ridge = hip === "hip" ? R.top : R.ridge, inn = hip !== "hip" && get(spec, "ridge", V === "shingle" ? "along" : "in") === "in";
      const yS = H.FH - 0.72; let WK = null;
      const awn = V !== "gallery" && get(spec, "awn", undefined);
      if (W) {
        WK = TP.walk(H, { d: W.d, y: 2.7, kind: V === "gallery" && H.ST > 1 ? "gallery" : "shed", post: V === "tin" ? 0.22 : 0.15, bay: V === "tin" ? 4 : 2.6, trim: TRIM, roof: roof, mat: RMAT, deck: 0x8a7a64, rail: TRIM });
      }
      if (inn) {
        // the loft door in the gable, boarded, and the beam that hauled nets up to it
        const low = H.ST === 1 && WK ? WK.top + 0.92 : H.rTop + (H.ST === 1 ? 0.5 : 0.15), y0 = Math.max(low, H.rTop + 0.15), y1 = Math.min(ridge - 0.75, y0 + 1.7);      // (over the name, wherever that is)
        if (y1 - y0 > 0.9 && V === "tin") {
          H.fb(df, -0.95, 0.95, y0, y1, P, P + 0.05, acc); for (const s of [-1, 0, 1]) H.fb(df, s * 0.95 - 0.05, s * 0.95 + 0.05, y0, y1, P + 0.04, P + 0.09, TRIM); H.fb(df, -1.05, 1.05, y1, y1 + 0.14, P, P + 0.12, TRIM);
          const o = Math.min(1.35, get(spec, "reach", 1.4) - 0.05); if (o > 0.75) { H.fb(df, -0.1, 0.1, ridge - 0.5, ridge - 0.28, 0, o, 0x3a3a3c); H.fb(df, -0.07, 0.07, ridge - 0.86, ridge - 0.5, o - 0.23, o - 0.09, IRON); H.fb(df, -0.015, 0.015, y1 - 0.4, ridge - 0.86, o - 0.18, o - 0.14, IRON); }
        } else if (y1 - y0 > 0.8) { H.fb(df, -0.5, 0.5, y0 + 0.3, y0 + 1.2, P, P + 0.05, TRIM); for (let y = y0 + 0.38; y < y0 + 1.1; y += 0.14) H.fb(df, -0.4, 0.4, y, y + 0.08, P + 0.04, P + 0.08, shade(TRIM, 0.7)); }
      }
      const sg = { w: Math.min(5.6, half * 1.3), paint: paint, awn: awn };
      if (!WK) TP.sign(H, Object.assign(sg, { y0: yS, y1: yS + 0.54, at: 0.13 }));
      else if (H.ST === 1 && inn) TP.sign(H, Object.assign(sg, { y0: WK.top + 0.14, y1: WK.top + 0.7, at: P + 0.02, awn: false }));      // on the wall over the porch
      else TP.walkSign(H, WK, sg);
      H.publish({ body: wall, trim: TRIM, roof: roof });
    },
  });

  // ============================================================
  //  PUEBLO
  // ============================================================
  CBZ.registerFacade("pueblo", {
    label: "Adobe shop", structure: "brick", crownsRoof: true, ownDoor: true, maxStoreys: 3, window: "house",
    build: function (ctx, F, spec) {
      const V = get(spec, "variant", choose(ctx, 0x631, ["pueblo", "territorial", "mission"])), WALL = ctx.color, W = get(spec, "walk", null), lite = ctx.lite;
      const TRIM = get(spec, "trim", choose(ctx, 0x632, [0x2f7f86, 0x3a5a8a, 0x6b4a2e, 0xe8e0cc])), WOOD = get(spec, "accent", 0x6e5038), WHITE = 0xe9e2d0;
      const H = body(ctx, F, { base: WALL, upper: WALL, bmat: "adobe", umat: "adobe", wear: get(spec, "wear", 1), proj: 0.16, top: ctx.rTop + 0.02, win: { per: 3.8, w: 1.1, sill: 1.0, head: 2.2 } });
      const df = H.df, half = H.half, P = H.P, rT = H.rTop, pTop = rT + H.PP + 0.14;
      F.windowFrame(ctx, TRIM);
      for (const w of H.holes) {
        const f = w.f, a = w.t0, b = w.t1;
        if (V === "territorial") { H.fb(f, a - 0.12, b + 0.12, w.y1 + 0.015, w.y1 + 0.17, P - 0.01, P + 0.05, WHITE); H.fb(f, a - 0.02, b + 0.02, w.y1 + 0.17, w.y1 + 0.26, P - 0.01, P + 0.05, WHITE); H.fb(f, a - 0.12, a - 0.01, w.y0, w.y1, P - 0.01, P + 0.04, WHITE); H.fb(f, b + 0.01, b + 0.12, w.y0, w.y1, P - 0.01, P + 0.04, WHITE); }
        else H.fb(f, a - 0.24, b + 0.24, w.y1 + 0.01, w.y1 + 0.19, P - 0.03, P + 0.035, WOOD);
        H.fb(f, a - 0.06, b + 0.06, w.y0 - 0.1, w.y0 - 0.01, P - 0.01, P + 0.06, V === "territorial" ? WHITE : shade(WALL, 1.1));
      }
      /* THE PARAPET IS PLASTER, laid on by hand: its top leans in a little each
         course and it is higher over one end of the front than the other. */
      const hi = H.sign(0x634), cut = half * (0.15 + 0.35 * H.hash(0x635)) * hi, lift = V === "mission" ? 0.5 : 0.45 + 0.75 * H.hash(0x636);
      const wallTop = function (f, a, b, y0, y1) {
        const s = [[0, 0], [0.09, 0.05], [0.16, 0.12]], n = y1 - 0.16;
        H.fb(f, a, b, y0, n, -0.46, P, WALL); H.skin(f, y0, n, [], WALL, P, { mat: "adobe", cover: true, t0: a, t1: b, foot: false, eave: false });
        for (let i = 0; i < 2; i++) H.fb(f, a + s[i + 1][1], b - s[i + 1][1], n + i * 0.08, n + (i + 1) * 0.08, -0.46 + s[i + 1][1], P - s[i + 1][1], WALL);
      };
      const brick = function (f, a, b, y) { if (V !== "territorial") return; H.fb(f, a - 0.02, b + 0.02, y, y + 0.09, -0.5, P + 0.05, 0x9a5640); H.fb(f, a - 0.04, b + 0.04, y + 0.09, y + 0.2, -0.53, P + 0.1, 0x8a4a36); };
      const E = half + P;
      if (hi > 0) { wallTop(df, -E, cut, rT, pTop + 0.12); wallTop(df, cut, E, rT, pTop + 0.12 + lift); brick(df, -E, cut, pTop + 0.12); brick(df, cut, E, pTop + 0.12 + lift); }
      else { wallTop(df, cut, E, rT, pTop + 0.12); wallTop(df, -E, cut, rT, pTop + 0.12 + lift); brick(df, cut, E, pTop + 0.12); brick(df, -E, cut, pTop + 0.12 + lift); }
      for (const f of H.faces) { if (f === df) continue; const x = f.horiz === df.horiz, a = -f.span / 2 - (x ? P : 0), b = f.span / 2 + (x ? P : 0); wallTop(f, x ? a : a + 0.3, x ? b : b - 0.3, rT, pTop); brick(f, x ? a : a + 0.3, x ? b : b - 0.3, pTop); }
      // buttresses at the corners, thick at the foot
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const y = i * (H.FH * 0.92) / 4, k = 0.34 - i * 0.08; H.fb(df, s < 0 ? -E - 0.02 : half - 0.5 - k * 0.6, s < 0 ? -half + 0.5 + k * 0.6 : E + 0.02, y, y + H.FH * 0.23, 0, P + k, WALL); }
      if (V === "mission") {
        // a curved gable over the door with a bell in it
        const a = Math.min(2.6, half * 0.42), y0 = pTop + 0.1, n = lite ? 4 : 7;
        for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, w = a * Math.sqrt(1 - u * u), y = y0 + i * 1.7 / n; if (u > 0.22 && u < 0.72) { H.fb(df, -w, -0.38, y, y + 1.7 / n, -0.3, P + 0.02, WALL); H.fb(df, 0.38, Math.max(0.42, w), y, y + 1.7 / n, -0.3, P + 0.02, WALL); } else H.fb(df, -w, w, y, y + 1.7 / n, -0.3, P + 0.02, WALL); }
        H.fb(df, -0.2, 0.2, y0 + 0.55, y0 + 0.9, -0.15, 0.1, 0x7a6236); H.fb(df, -0.34, 0.34, y0 + 1.1, y0 + 1.18, -0.08, 0.04, WOOD); H.fb(df, -a * 0.4, a * 0.4, y0 + 1.7, y0 + 1.79, -0.34, P + 0.06, WHITE);
      }
      // the roof beams' ends through the wall, and the spouts between them
      const vigas = function (f, y, a, b, step) { const n = Math.max(2, Math.round((b - a) / step)); for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n, u = 0.36 + 0.14 * H.hash(0x650 + i + f.s * 31); H.fb(f, t - 0.09, t + 0.09, y, y + 0.18, P - 0.05, P + u, WOOD); } };
      if (V !== "territorial") { vigas(df, rT - 0.42, -half + 0.6, half - 0.6, lite ? 2 : 1.05); if (H.ST > 1 && !W) vigas(df, H.FH + 0.18, -half + 0.6, half - 0.6, lite ? 2 : 1.05); }
      for (const f of H.faces) if (f !== df) for (const u of [-0.28, 0.24]) { const t = f.span * u; H.fb(f, t - 0.13, t + 0.13, rT + 0.02, rT + 0.2, -0.4, P + 0.5, WOOD); H.fb(f, t - 0.1, t + 0.1, Math.max(0.2, rT - 2.2), rT, P, P + 0.012, shade(WALL, 0.84)); }
      const paint = paintOf(ctx, spec, [[0xe9dfc6, 0x7a3a22, "serif"], [0x2f6f76, 0xf0e6cc, "serif"], [0x7a3a22, 0xf2e4c4, "slab"], [0xd9b25a, 0x4a2a1a, "script"]]);
      if (W) {
        const y = 2.62; TP.walk(H, { d: W.d, y: y, kind: "flat", post: 0.26, bay: 2.9, trim: WOOD, round: !lite, corbel: true, roof: WALL, deck: 0xa8886a });
        const n = Math.round((2 * half - 0.8) / (lite ? 2 : 1)); for (let i = 0; i <= n; i++) { const t = -half + 0.4 + (2 * half - 0.8) * i / n; H.fb(df, t - 0.08, t + 0.08, y + 0.24, y + 0.4, 0.2, W.d + 0.14, WOOD); }
        H.fb(df, -E, E, y + 0.38, y + 0.86, W.d - 0.32, W.d + 0.02, WALL); H.fb(df, -E + 0.05, E - 0.05, y + 0.86, y + 0.93, W.d - 0.28, W.d - 0.03, WALL);
        for (const s of [-1, 1]) H.fb(df, s < 0 ? -E : E - 0.3, s < 0 ? -E + 0.3 : E, y + 0.38, y + 0.86, 0, W.d - 0.32, WALL);
        TP.sign(H, { y0: y + 0.46, y1: y + 0.94, w: Math.min(4.8, half * 1.1), at: W.d + 0.03, paint: paint, awn: false });
      } else TP.sign(H, { y0: H.FH - 0.7, y1: H.FH - 0.16, w: Math.min(5, half * 1.25), at: P + 0.02, paint: paint, awn: H.hash(0x638) < 0.5 });
      // strings of red peppers by the door posts
      if (!lite && H.hash(0x639) < 0.6) for (const s of [-1, 1]) { const t = s * (half - 0.3), n = P + 0.28, R = 0xb23a22; H.clad(df, t - 0.1, t + 0.1, 1.66, 2.02, n, n + 0.13, "leaf", R); H.clad(df, t - 0.07, t + 0.07, 1.38, 1.66, n, n + 0.1, "leaf", R); H.mb(df, t - 0.012, t + 0.012, 2.02, 2.2, n + 0.04, n + 0.06, 0xb09a6a); }
      H.fb(H.faces[0], -0.6, 0.6, rT + 0.02, rT + 0.62, -H.D / 2 - 0.5, -H.D / 2 + 0.5, WALL);      // a vent block, out on the roof
      ctx.lbox(0, rT + H.PP + 0.7, 0, 0.5, 1.4, 0.5, WALL);
      H.publish({ body: WALL, trim: TRIM, roof: WALL });
    },
  });

  // ============================================================
  //  SEAFRONT
  // ============================================================
  CBZ.registerFacade("seafront", {
    label: "Seafront shop", structure: "concrete", crownsRoof: true, ownDoor: true, maxStoreys: 4, window: "loft",
    build: function (ctx, F, spec) {
      const V = get(spec, "variant", choose(ctx, 0x651, ["frame", "fins", "screen", "band"])), WALL = ctx.color, W = get(spec, "walk", null), lite = ctx.lite;
      const TRIM = get(spec, "trim", 0xf0eee8), acc = get(spec, "accent", choose(ctx, 0x652, [0xd97a5a, 0x3f8f92, 0xe0b04a, 0x2f5f7a, 0x6a7a5a])), upper = get(spec, "upper", WALL);
      const H = body(ctx, F, { base: WALL, upper: upper, bmat: "concrete", umat: "stucco", wear: get(spec, "wear", 0), proj: 0.08, win: { per: 4.2, w: 2.6, sill: 0.75, head: 2.65 }, frontWin: { per: 4.4, w: 3.1, sill: 0.62, head: 2.7 } });
      const df = H.df, half = H.half, P = H.P, rT = H.rTop, top = rT + H.PP;
      F.windowFrame(ctx, 0x2a2f34);
      for (const f of H.faces) { F.windowStyle(ctx, f.s, "*", "curtain"); }
      const sd = Math.min(0.5, get(spec, "side", 0.7) - 0.1);
      // the floor slabs run out past the glass, the roof slab further
      for (let k = 1; k < H.ST; k++) for (const f of H.faces) { const e = f.horiz ? 0.24 : 0; H.fb(f, -f.span / 2 - e, f.span / 2 + e, k * H.FH - 0.06, k * H.FH + 0.18, 0, f === df && V === "frame" ? 0.9 : 0.24, TRIM); }
      const yr = top + 0.08; H.ab(-H.W / 2 - sd, H.W / 2 + sd, yr, yr + 0.2, -H.D / 2 - sd, H.D / 2 + sd, TRIM); H.ab(-H.W / 2 + 0.6, H.W / 2 - 0.6, yr + 0.2, yr + 0.34, -H.D / 2 + 0.6, H.D / 2 - 0.6, 0x8c8a84);
      const y0 = H.FH + 0.18, y1 = yr;
      if (V === "frame" && H.ST > 1) {
        for (const s of [-1, 1]) H.fb(df, s < 0 ? -half : half - 0.24, s < 0 ? -half + 0.24 : half, H.FH - 0.06, y1, 0, 0.9, TRIM);
        const n = Math.max(2, Math.round(2 * half / 4.4)); for (let i = 1; i < n; i++) { const t = -half + 2 * half * i / n; H.fb(df, t - 0.08, t + 0.08, y0, y1, 0, 0.84, TRIM); }
        for (let k = 1; k < H.ST; k++) { const y = k * H.FH + 0.18; H.fb(df, -half + 0.24, half - 0.24, y + 0.86, y + 0.92, 0.78, 0.84, IRON); H.fb(df, -half + 0.24, half - 0.24, y + 0.03, y + 0.8, 0.8, 0.82, 0x9fc0c4); H.platF(df, -half + 0.24, half - 0.24, 0, 0.9, y); }
      } else if (V === "fins") {
        const n = Math.round(2 * half / (lite ? 1.6 : 0.8)); for (let i = 0; i <= n; i++) { const t = -half + 0.05 + (2 * half - 0.1) * i / n; H.fb(df, t - 0.05, t + 0.05, y0 - (H.ST > 1 ? 0 : 0.5), y1, P, 0.42, H.ST > 1 ? acc : TRIM); }
      } else if (V === "screen") {
        // pierced blocks before one end of the front
        const s = H.sign(0x655), a = s > 0 ? half * 0.3 : -half + 0.1, b = s > 0 ? half - 0.1 : -half * 0.3, m = lite ? 0.8 : 0.44;
        for (let y = y0; y < y1 - 0.05; y += m) H.fb(df, a, b, y, y + 0.09, 0.3, 0.42, acc);
        for (let t = a; t <= b + 0.01; t += m) H.fb(df, t - 0.045, t + 0.045, y0, y1, 0.31, 0.41, acc);
      } else for (let k = 1; k <= H.ST; k++) { const y = Math.min(k * H.FH + 0.18, rT + 0.1); H.fb(df, -half - 0.02, half + 0.02, y, y + 0.36, P, 0.18, acc); }
      // the canopy: a thin slab out over the pavement, a lit strip under its edge
      const dC = W ? W.d : 1.0, yc = H.FH - 0.16;
      H.fb(df, -half, half, yc, yc + 0.16, 0, dC, TRIM); H.fb(df, -half + 0.2, half - 0.2, yc - 0.03, yc, dC - 0.35, dC - 0.25, 0xfff0d0);
      if (W) for (const s of [-1, 1]) { const t = s * (half - 0.5); if (ctx.column) { const q = H.pt(df, t, dC - 0.3); ctx.column(q.x, 0, q.z, 0.09, yc, 0xd8d6d0, 10); H.solidF(df, t - 0.09, t + 0.09, 0, yc, dC - 0.39, dC - 0.21); } }
      const paint = paintOf(ctx, spec, [[0xf4f2ec, 0x22282e, "thin"], [0x22282e, 0xf4f2ec, "thin"], [acc, 0xffffff, "plain"]]);
      paint.edge = paint.bg;
      TP.sign(H, { y0: yc + 0.22, y1: yc + 0.78, w: Math.min(5.4, half * 1.2), at: dC - 0.16, paint: paint, awn: false });
      // on the roof: the plant behind a louvred screen, or a shade of slats
      const u = H.hash(0x656), cx = (u - 0.5) * H.W * 0.3, cz = -df.out * (df.horiz ? H.D * 0.12 : 0);
      if (u < 0.5) { H.ab(cx - 1.6, cx + 1.6, yr + 0.34, yr + 1.75, cz - 1.2, cz + 1.2, 0xb8b6b0); if (!lite) for (let y = yr + 0.5; y < yr + 1.6; y += 0.22) H.ab(cx - 1.65, cx + 1.65, y, y + 0.07, cz - 1.25, cz + 1.25, 0x8a8884); }
      else {
        // a terrace set back from the edge: a boarded deck, a rail round it, a shade of slats over tables and benches
        const y = yr + 0.34, tw = Math.min(6.4, H.W * 0.5) / 2, td = Math.min(4.6, H.D * 0.42) / 2, WO = 0x7a5a3c, WD = 0x8c7456, bx = -H.W / 2 + 0.9 + tw + u % 0.5 * 2 * Math.max(0, H.W - 1.8 - 2 * tw), bz = 0;
        H.ab(bx - tw, bx + tw, y, y + 0.14, bz - td, bz + td, WD); H.cover([[bx - tw, y + 0.148, bz - td], [bx + tw, y + 0.148, bz - td], [bx + tw, y + 0.148, bz + td], [bx - tw, y + 0.148, bz + td]], [0, 1, 0], "plank", WD, { bare: true });
        for (const s of [-1, 1]) { H.ab(bx - tw, bx + tw, y + 1.04, y + 1.1, bz + s * (td - 0.04) - 0.03, bz + s * (td - 0.04) + 0.03, IRON); H.ab(bx + s * (tw - 0.04) - 0.03, bx + s * (tw - 0.04) + 0.03, y + 1.04, y + 1.1, bz - td, bz + td, IRON); H.ab(bx - tw + 0.06, bx + tw - 0.06, y + 0.2, y + 0.98, bz + s * (td - 0.04) - 0.01, bz + s * (td - 0.04) + 0.01, 0xa8c4c6); H.ab(bx + s * (tw - 0.04) - 0.01, bx + s * (tw - 0.04) + 0.01, y + 0.2, y + 0.98, bz - td + 0.06, bz + td - 0.06, 0xa8c4c6); }
        const px = tw - 0.5, pz = td - 0.5;
        for (const a of [-1, 1]) for (const b of [-1, 1]) H.ab(bx + a * px - 0.07, bx + a * px + 0.07, y + 0.14, y + 2.5, bz + b * pz - 0.07, bz + b * pz + 0.07, WO);
        for (const b of [-1, 1]) H.ab(bx - px - 0.35, bx + px + 0.35, y + 2.5, y + 2.68, bz + b * pz - 0.05, bz + b * pz + 0.05, WO);
        const n = lite ? 6 : 12; for (let i = 0; i <= n; i++) { const x = bx - px - 0.2 + (2 * px + 0.4) * i / n; H.ab(x - 0.035, x + 0.035, y + 2.68, y + 2.8, bz - pz - 0.35, bz + pz + 0.35, WO); }
        for (const a of [-0.5, 0.5]) { const x = bx + a * px * 1.1; H.ab(x - 0.4, x + 0.4, y + 0.82, y + 0.87, bz - 0.75, bz + 0.75, WD); H.ab(x - 0.06, x + 0.06, y + 0.14, y + 0.82, bz - 0.06, bz + 0.06, IRON); for (const s of [-1, 1]) { H.ab(x + s * 0.68 - 0.16, x + s * 0.68 + 0.16, y + 0.54, y + 0.6, bz - 0.7, bz + 0.7, acc); for (const e of [-1, 1]) H.ab(x + s * 0.68 - 0.13, x + s * 0.68 + 0.13, y + 0.14, y + 0.54, bz + e * 0.55 - 0.03, bz + e * 0.55 + 0.03, IRON); } }
      }
      H.publish({ body: WALL, trim: TRIM, roof: TRIM });
    },
  });
})();
