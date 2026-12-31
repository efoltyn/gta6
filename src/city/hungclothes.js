/* ============================================================
   city/hungclothes.js: CLOTHES ON HANGERS, the ones he will wear.

   A garment in a shop was cut out of a flat shape and hung square to the wall:
   from the door it read as a suit painted on it (the owner: "a bunch of fake
   painted suits in walls and some real mannequins, I want all real"). The
   mannequins were right because they ARE the game's own clothes: the body
   everybody has, dressed through the one wear path. So is this now.

     THE CUT    the clothes are taken off a dressed body (CBZ.human.build): its
                jacket shell, its shirt and collar, its sleeves, its trousers.
                They are let down onto a hanger (the arms fall straight, the
                chest goes flat, the neck stands open on its lining) and thinned
                to what one sees at arm's length. Once per cut, for all shops
     THE CLOTH  each garment's own sheet (the 256 px one that body wears: weave,
                stripe, lapels, buttons, shading) on one page for the rail
     THE RAIL   one instanced mesh per cut. A garment that is taken is gone from
                its hanger, and the hanger is left

   CBZ.hungClothes.rail() -> R
     R.add(visualId, matrix, o) a garment: its rail point at the matrix' origin,
                                its front to +z (o.fold: lying folded on what
                                is there, its lower edge to +z; o.low: behind
                                another, plain cut); returns a handle
     R.buildSteps(group)        draws them (a generator)
     R.show(handle, on)         taken off its hanger, or hung back
     R.look(eye)                near ones whole, far ones plain (a few times a second)
     R.dispose()
   CBZ.hungClothes.kindOf(visualId) -> "jacket" | "top" | "hoodie" | "dress" | "trousers" | null
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const KEY = 0xff00ff;                    // his skin, while the sheets are painted: cut out of them
  const PHONE = CBZ.deviceClass === "phone";
  // the page: a garment has a square for its sheet and a strip under it (its shirt collar; a hood's or a lining's plain cloth)
  const SQ = PHONE ? 128 : 256, STRIP = SQ / 8, CELL = SQ + STRIP, COLS = 8, IN = SQ / CELL;
  const FINE = PHONE ? 1500 : 3200, PLAIN = PHONE ? 420 : 860, SEWN = PHONE ? 0.35 : 0.55, NEAR = PHONE ? 3.6 : 5;

  // the plain cloths of a garment, one swatch each, whatever their colours: so every suit is one cut
  const SWATCH = { sleeve: 0, dresscollar: 1, shirtcollar: 1, crewneck: 1, standcollar: 1, suitfront: 2, peakfront: 2, workfront: 2, gilet: 2, tie: 3, tieshort: 3, bow: 3, hood: 4, apron: 5 };

  function kindOf(id) {
    const sp = CBZ.cityComposableSpec ? CBZ.cityComposableSpec(id) : null; if (!sp) return null;
    const p = sp.painted;
    if (p) return /dress/.test(p) ? "dress" : "top";
    return sp.slot === "legs" ? "trousers" : sp.slot === "neck" ? "tie" : "top";
  }

  // ---- the bodies the clothes come off: one a build, dressed again for each garment
  const RIG = {};
  function dressed(kind, id) {
    const k = kind === "dress" ? "f" : "m";
    const rig = RIG[k] || (RIG[k] = CBZ.human.build({ build: k, physique: "slim", skin: KEY, hair: 0x101010, eye: 0x101010, legs: 0x2a2d34, torso: 0xf1f2ec, collar: 0xf1f2ec, arms: 0xf1f2ec, shoes: 0x1c1d22 }));
    const rec = CBZ.cityDisplayGarment ? CBZ.cityDisplayGarment(id) : null;
    if (rec && CBZ.cityRecolorRig) CBZ.cityRecolorRig(rig, rec.colors, rec);
    else CBZ.cityApplyComposite(rig, { shirt: 0xf1f2ec, legs: 0x2a2d34, items: [id] });
    const p = rig.parts || {}; if (p.la) p.la.rotation.z = -0.05; if (p.ra) p.ra.rotation.z = 0.05;      // the sleeves fall straight
    return rig;
  }
  /* which of his parts the garment is, and where on its piece of the page each is painted: 0 his clothes' sheet, 1 the
     collar's strip, 9 a skirt's own sheet, 2.. a plain cloth (a hood, a cuff, a collar, lapels, a tie: a pattern is in the
     sheet, and what is sewn on over it is modelled, entities/wornkit.js). `sewn` are cuts of their own: a tie is a tie on
     any suit. */
  function partsOf(rig, kind, fold) {
    const S = rig.skinSlots || {}, L = [], plain = [], main = rig._clothesMat, add = function (k, w) { for (const m of [].concat(S[k] || [])) if (m && m.visible) L.push([m, w]); };
    const swatch = function (role, c) { const i = SWATCH[role] == null ? 6 : SWATCH[role]; plain[i] = c; return 2 + i; };
    if (kind === "trousers") { add("legs", "upper"); add("legsLower", "lower"); add("pelvis", "seat"); }
    else if (kind !== "tie") {
      const j = rig._jacketMesh && rig._jacketMesh.visible ? rig._jacketMesh : null;
      if (j) L.push([j, "jacket"]);
      add("torso", j ? "shirt" : "body"); add("collar", "neck");
      if (!fold) { add("arms", "upper"); add("armsLower", "lower"); rig.group.traverse(function (o) { if (o.name === "cuff" && o.visible && o.isMesh) L.push([o, "sleeve"]); }); }
      if (rig._hoodMesh && rig._hoodMesh.visible) L.push([rig._hoodMesh, "hood"]);
      if (kind === "dress") add("pelvis", "waist");
      if (kind === "dress" && rig._skirtMesh && rig._skirtMesh.visible) L.push([rig._skirtMesh, "skirt"]);
      if (j) for (const m of [].concat(S.legs || []).slice(0, 1)) if (m) L.push([m, "folded"]);      // a suit's trousers, over its hanger's bar
    }
    const Q = L.map(function (q) {
      const m = q[0].material, map = m && m.map;
      if (!map) { const c = m && m.color ? m.color.getHex() : 0x808080; return c === KEY ? null : { g: q[0].geometry, M: q[0].matrixWorld, what: q[1], on: swatch(q[1], c), thin: q[1] === "hood" }; }
      return { g: q[0].geometry, M: q[0].matrixWorld, what: q[1], on: q[1] === "neck" ? 1 : q[1] === "skirt" && m !== main ? 9 : 0, map: map };
    }).filter(Boolean);
    const k = rig._wornKit, W = CBZ.wornKit, sewn = [];
    if (k && k.visible && W && kind !== "trousers") {
      const h = String(k.userData.kind).split("#"), all = h[1] ? parseInt(h[1], 16) : k.userData.tint;
      for (const part of h[0].split("+")) {
        const a = part.split("@"); if (/belt|bag|pin/.test(a[0]) || kind === "tie" && !/tie|bow/.test(a[0])) continue;
        const g = W.geometry(rig, a[0]), c = a[1] ? parseInt(a[1], 16) : all; if (g) sewn.push({ g: g, M: k.matrixWorld, what: "sewn", name: a[0], thin: true, on: swatch(a[0], W.KINDS[a[0]].tint && c != null ? c : 0xffffff) });
      }
    }
    return { parts: Q, sewn: sewn, plain: plain, quilted: sewn.some(function (q) { return q.name === "gilet"; }), sig: Q.map(function (q) { return q.what[0] + q.on; }).join(""), wide: Q.some(function (q) { return q.on === 9; }) ? 2 : 1 };
  }

  // ---- THE CUT ------------------------------------------------------------------
  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
  const clamp = function (v) { return Math.max(0.004, Math.min(0.996, v)); };
  // where a corner lies on its garment's piece of the page (from the top)
  function onPage(on, u, v, flip, out) {
    const t = clamp(flip ? 1 - v : v); u = clamp(u);
    if (on === 1) out.push(u * 0.5, IN + t * (1 - IN)); else if (on === 9) out.push(1 + u, t * IN); else if (on) out.push(0.5625 + ((on - 2) & 3) * 0.125, IN + (1 - IN) * (on < 6 ? 0.25 : 0.75)); else out.push(u, t * IN);
  }
  // a part of his clothes, loose: P place, N normal, U where it is painted, T its tint, I corners
  function loose(q) {
    const g = q.g, A = g.attributes, I = g.index ? g.index.array : null, n = A.position.count, M = q.M, O = { P: [], N: [], U: [], T: [], I: [] }; _m3.getNormalMatrix(M);
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(A.position, i).applyMatrix4(M); _n.fromBufferAttribute(A.normal, i).applyMatrix3(_m3).normalize();
      O.P.push(_v.x, _v.y, _v.z); O.N.push(_n.x, _n.y, _n.z); if (A.color && !q.map) O.T.push(A.color.getX(i), A.color.getY(i), A.color.getZ(i)); else O.T.push(1, 1, 1); onPage(q.on, A.uv ? A.uv.getX(i) : 0.5, A.uv ? A.uv.getY(i) : 0.5, !q.map || q.map.flipY !== false, O.U);
    }
    for (let i = 0, c = I ? I.length : n; i < c; i++) O.I.push(I ? I[i] : i);
    return O;
  }
  function only(q, keep) {
    const I = []; for (let i = 0; i < q.I.length; i += 3) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { const a = q.I[i + k] * 3; x += q.P[a] / 3; y += q.P[a + 1] / 3; z += q.P[a + 2] / 3; } if (keep(x, y, z)) I.push(q.I[i], q.I[i + 1], q.I[i + 2]); }
    q.I = I; return q;
  }
  // the inside of a part: turned round, a hair in, and dark
  function lining(q, dark, into) {
    const O = { P: [], N: [], U: q.U.slice(), T: q.T.map(function (t) { return t * dark; }), I: [] };
    for (let i = 0; i < q.P.length; i++) { O.P.push(q.P[i] - q.N[i] * (into || 0.007)); O.N.push(-q.N[i]); }
    for (let i = 0; i < q.I.length; i += 3) O.I.push(q.I[i], q.I[i + 2], q.I[i + 1]);
    return O;
  }
  // a pair of trousers folded in half over the bar: the two creased legs on each other, their fold and hems below the jacket
  function folded(q) {
    const g = q.g, A = g.attributes, O = { P: [], N: [], U: [], T: [], I: [] }; let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    for (let i = 0; i < A.position.count; i++) if (A.normal.getZ(i) > 0.6) { const u = A.uv.getX(i), v = A.uv.getY(i); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const W = 0.115, Y0 = -0.27, Y1 = -0.9, ring = [[-W, 0], [-W * 0.92, 0.016], [0, 0.024], [W * 0.92, 0.016], [W, 0], [W * 0.92, -0.016], [0, -0.024], [-W * 0.92, -0.016]], rows = [[Y0, 1], [Y1 + 0.03, 1], [Y1 + 0.006, 0.8], [Y1, 0]];
    for (const r of rows) for (let i = 0; i <= 8; i++) {
      const c = ring[i % 8], f = i <= 4 ? i / 4 : (8 - i) / 4, a = Math.atan2(c[1] * 3, c[0]); O.P.push(c[0] * (0.6 + 0.4 * r[1]), r[0], c[1] * r[1]); _n.set(Math.cos(a) * 0.35, r[1] < 0.5 ? -1 : 0, Math.sin(a)).normalize(); O.N.push(_n.x, _n.y, _n.z);
      O.T.push(0.94, 0.94, 0.94); onPage(q.on, u0 + (u1 - u0) * (0.06 + 0.88 * f), v0 + (v1 - v0) * (0.15 + 0.7 * (r[0] - Y1) / (Y0 - Y1)), !q.map || q.map.flipY !== false, O.U);
    }
    for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < 8; i++) { const a = r * 9 + i, b = a + 9; O.I.push(a, a + 1, b, a + 1, b + 1, b); }
    return O;
  }
  /* ONE SLEEVE, ONE LEG. An elbow and a knee are two closed ends in each other, for a joint that bends; in cloth that only
     hangs, that is a step. The upper one ends on the ring of the lower one it reaches. */
  function oneLimb(u, l) {
    const uy = u.g.attributes.position, ly = l.g.attributes.position, rows = function (p) { return Array.from(new Set(Array.from({ length: p.count }, function (_, i) { return Math.round(p.getY(i) * 1000); }))).sort(function (a, b) { return a - b; }); };
    const row = function (p, y) { const L = []; for (let i = 0; i < p.count; i++) if (Math.round(p.getY(i) * 1000) === y) L.push(i); return L; }, high = function (q, L) { let y = 0; for (const i of L) y += q.P[i * 3 + 1] / L.length; return y; };
    const yu = rows(uy)[3], U = row(uy, yu), hu = high(u, U); let yl = null, L = null;
    for (const y of rows(ly).reverse()) { const r = row(ly, y); if (high(l, r) < hu - 0.018) { yl = y; L = r; break; } }
    if (!L) return;
    const mid = [0, 0]; for (const i of L) { mid[0] += l.P[i * 3] / L.length; mid[1] += l.P[i * 3 + 2] / L.length; } const mu = [0, 0]; for (const i of U) { mu[0] += u.P[i * 3] / U.length; mu[1] += u.P[i * 3 + 2] / U.length; }
    u.I = cutRows(u, function (i) { return Math.round(uy.getY(i) * 1000) >= yu; }); l.I = cutRows(l, function (i) { return Math.round(ly.getY(i) * 1000) <= yl; });
    for (const i of U) {
      const a = Math.atan2(u.P[i * 3] - mu[0], u.P[i * 3 + 2] - mu[1]); let best = L[0], d = 9;
      for (const k of L) { let e = Math.abs(Math.atan2(l.P[k * 3] - mid[0], l.P[k * 3 + 2] - mid[1]) - a); if (e > Math.PI) e = Math.PI * 2 - e; if (e < d) { d = e; best = k; } }
      for (let c = 0; c < 3; c++) { u.P[i * 3 + c] = l.P[best * 3 + c]; const n = u.N[i * 3 + c] + l.N[best * 3 + c]; u.N[i * 3 + c] = l.N[best * 3 + c] = n / 2; }
    }
  }
  function cutRows(q, keep) { const I = []; for (let i = 0; i < q.I.length; i += 3) if (keep(q.I[i]) && keep(q.I[i + 1]) && keep(q.I[i + 2])) I.push(q.I[i], q.I[i + 1], q.I[i + 2]); return I; }
  /* FOLDED FOR A TABLE: its front lies up with the collar at the back, the sleeves and the tails are under it. Its own chest,
     laid flat on a pillow of its own cloth, whose front is the fold. */
  function flat(L, trousers) {
    const W = trousers ? 0.125 : 0.135, D = 0.15, H = 0.034, O = join(L), top = 1.585;
    for (let i = 0; i < O.P.length; i += 3) {
      const x = O.P[i], y = O.P[i + 1], z = O.P[i + 2], nx = O.N[i], ny = O.N[i + 1], nz = O.N[i + 2], w = top - y - D - 0.05, lim = function (v, m) { return Math.max(-m, Math.min(m, v)); }, e = Math.max(Math.abs(x) / (W - 0.012), w / (D - 0.012)), dip = Math.max(0, Math.min(1, (e - 0.78) / 0.22));
      O.P[i] = lim(x, W - 0.016); O.P[i + 1] = H - 0.006 + Math.max(-0.01, z) * 0.16 * (1 - dip) - dip * dip * 0.012; O.P[i + 2] = Math.min(w, D - 0.016); _n.set(nx, nz * 3, -ny).normalize(); O.N[i] = _n.x; O.N[i + 1] = _n.y; O.N[i + 2] = _n.z;
    }
    return O;
  }
  // a tie lying on its back, its point to the front
  function laid(O) {
    const low = new Map(); let y0 = 9, y1 = -9;
    for (let i = 0; i < O.P.length; i += 3) { const k = Math.round(O.P[i + 1] * 60); low.set(k, Math.min(low.has(k) ? low.get(k) : 9, O.P[i + 2])); y0 = Math.min(y0, O.P[i + 1]); y1 = Math.max(y1, O.P[i + 1]); }
    for (let i = 0; i < O.P.length; i += 3) {
      const y = O.P[i + 1], z = O.P[i + 2] - low.get(Math.round(y * 60)), n = O.N[i + 1]; O.P[i + 1] = 0.004 + z; O.P[i + 2] = (y0 + y1) / 2 - y; O.N[i + 1] = O.N[i + 2]; O.N[i + 2] = -n;
    }
    return O;
  }
  function pillow(q, trousers) {
    const g = q.g, A = g.attributes, O = { P: [], N: [], U: [], T: [], I: [] }; let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    for (let i = 0; i < A.position.count; i++) if (A.normal.getZ(i) > 0.7) { const u = A.uv.getX(i), v = A.uv.getY(i); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const W = trousers ? 0.125 : 0.135, D = 0.15, H = 0.034, R = 0.016, S = 6, flip = !q.map || q.map.flipY !== false;
    // rings from its middle over the edge to under it: how far in, how high, how the cloth faces
    const rings = [[1, H, 0, 1], [0.5, H + 0.002, 0.05, 1], [0.12, H - 0.001, 0.3, 0.95], [0.03, H - R * 0.45, 0.8, 0.6], [0, H - R, 1, 0], [0.015, H * 0.5, 0.9, -0.1], [0, R * 0.8, 1, -0.1], [0.05, 0, 0.5, -0.8]];
    const out = function (k) { const t = (k % 32) / 32 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), p = function (v) { return Math.sign(v) * Math.pow(Math.abs(v), 0.28); }; return [p(c), p(s), c, s]; };
    for (const r of rings) for (let k = 0; k <= 32; k++) {
      const o = out(k), x = o[0] * W * (1 - r[0]), z = o[1] * D * (1 - r[0]); O.P.push(x, r[1], z); _n.set(o[2] * r[2], r[3], o[3] * r[2]).normalize(); O.N.push(_n.x, _n.y, _n.z);
      const lit = r[1] > H * 0.45 && r[1] < H * 0.55 ? 0.62 : 0.97; O.T.push(lit, lit, lit);
      onPage(q.on, u0 + (u1 - u0) * (0.5 + 0.38 * x / W), v0 + (v1 - v0) * (0.42 - 0.3 * z / D - 0.05 * (H - r[1]) / H), flip, O.U);
    }
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < 32; k++) { const a = r * 33 + k, b = a + 33; O.I.push(a, a + 1, b, a + 1, b + 1, b); }
    return O;
  }
  function join(L) {
    const O = { P: [], N: [], U: [], T: [], I: [] };
    for (const q of L) { const b = O.P.length / 3; for (const k of ["P", "N", "U", "T"]) for (const v of q[k]) O[k].push(v); for (const i of q.I) O.I.push(i + b); }
    return O;
  }
  /* LET DOWN ONTO THE HANGER. What is under a body's clothes is gone: the chest and the back come together, the hem more than
     the shoulders the wood holds; a shirt that was tucked in has its tail again. Collar just under the rail. */
  function hang(O, kind, tucked) {
    const wide = kind === "trousers", top = wide ? 1.035 : kind === "dress" ? 1.5 : 1.585, off = wide ? 0.085 : 0.05;
    for (let i = 0; i < O.P.length; i += 3) {
      let x = O.P[i], y = O.P[i + 1], z = O.P[i + 2]; const d = Math.max(0, Math.min(1, (top - y) / 0.75));
      if (tucked && y < 1.3) y = 1.3 - (1.3 - y) * 1.42;
      const f = wide ? 0.42 : kind === "dress" ? 0.62 - 0.1 * d : 0.66 - 0.16 * d; z *= f;
      if (wide) x *= 1 - 0.1 * Math.max(0, Math.min(1, (0.75 - y) / 0.6)); else if (kind === "dress") x *= 1 - 0.13 * Math.max(0, Math.min(1, (1.02 - y) / 0.4));
      O.P[i] = x; O.P[i + 1] = y - top - off; O.P[i + 2] = z;
      _n.set(O.N[i], O.N[i + 1], O.N[i + 2] / f).normalize(); O.N[i] = _n.x; O.N[i + 1] = _n.y; O.N[i + 2] = _n.z;
    }
    return O;
  }
  const CUTS = {};
  // the garment itself, and each thing sewn on it
  function* cutSteps(kind, got, fold) {
    const out = [], base = kind + (fold ? ":folded:" : ":"), key = base + got.sig + (got.quilted ? "q" : "");
    let tucked = false;
    for (const q of got.parts) if (q.what === "body" && kind === "top") { const b = q.g.boundingBox || (q.g.computeBoundingBox(), q.g.boundingBox); tucked = tucked || b.min.y * q.M.elements[5] + q.M.elements[13] > 0.98; }
    if (got.parts.length) { if (!CUTS[key]) CUTS[key] = yield* cutOne(key, kind, got.parts, fold, tucked, got.quilted, 1); out.push(CUTS[key]); }
    for (const q of got.sewn) {
      if (fold && kind !== "tie" && /apron|gilet/.test(q.name)) continue;
      const k = base + q.name + (tucked ? "t" : ""); if (!CUTS[k]) CUTS[k] = yield* cutOne(k, kind, [q], fold, tucked, false, 0); out.push(CUTS[k]); yield;
    }
    return out;
  }
  function* cutOne(key, kind, parts, fold, tucked, quilted, own) {
    const L = [], bar = [], main = parts.find(function (q) { return q.what === (kind === "trousers" ? "upper" : "body") || q.what === "jacket"; }), limbs = { upper: [], lower: [] };
    let O;
    for (const q of parts) {
      if (quilted && !fold && q.what === "body") continue;                         // (what is quilted over it is the whole of the coat's body)
      if (q.what === "folded") { bar.push(folded(q)); continue; }
      if (fold && (kind === "trousers" || q.what === "shirt")) continue;
      const p = loose(q);
      if (kind === "tie") { L.push(p, lining(p, 0.7, 0.002)); yield; continue; }
      if (q.what === "waist") only(p, function (x, y) { return y > 0.9; });
      if (q.what === "skirt") for (let i = 0; i < p.P.length; i += 3) if (p.P[i + 1] > 1.03) { p.P[i] *= 0.9; p.P[i + 1] += 0.025; p.P[i + 2] *= 0.9; }      // up under the bodice
      if (q.what === "upper" || q.what === "lower") { p.g = q.g; limbs[q.what].push(p); }
      if (q.thin) L.push(fold ? only(lining(p, 0.7, 0.003), function (x, y, z) { return y > 1.3 && Math.abs(x) < 0.125; }) : lining(p, 0.7, 0.003));      // (a single cloth: it has a back)
      if (fold) { L.push(only(p, function (x, y, z) { return y > 1.235 && Math.abs(x) < 0.131 && (z > 0.012 || y > 1.47); })); yield; continue; }
      // of the shirt in a jacket only its front is there to be seen, in the opening, and the neck
      if (q.what === "shirt") only(p, function (x, y, z) { return y > 1.44 || y > 1.02 && z > 0.02 && Math.abs(x) < 0.03 + (y - 1.02) * 0.24; });
      L.push(p);
      if (q.what === "jacket" || q.what === "body") L.push(only(lining(p, 0.42), function (x, y) { return y > 1.42 && Math.abs(x) < 0.095; }));      // what one sees down its neck
      yield;
    }
    limbs.upper.forEach(function (u, i) { if (limbs.lower[i]) oneLimb(u, limbs.lower[i]); });
    if (kind === "tie") O = laid(join(L));
    else if (fold) { O = flat(L); if (own) { const q = pillow(main, kind === "trousers"); O = L.length ? join([q, O]) : q; } }
    else { O = hang(join(L), kind, tucked); if (bar.length) O = join([O].concat(bar)); }
    yield;
    const n = O.I.length / 3, a = yield* thin(O, own ? fold ? FINE * 0.35 : FINE : n * SEWN); yield;
    return { key: key, fine: geoOf(O, a), plain: own ? geoOf(O, yield* thin(O, fold ? PLAIN * 0.4 : PLAIN, a)) : a.length > 1200 ? geoOf(O, yield* thin(O, a.length / 3 * 0.4, a)) : null };
  }
  function geoOf(O, I) {
    const id = new Map(), P = [], N = [], U = [], C = [], X = [];
    for (const i of I) { let k = id.get(i); if (k === undefined) { k = P.length / 3; id.set(i, k); const a = i * 3; P.push(O.P[a], O.P[a + 1], O.P[a + 2]); N.push(Math.round(O.N[a] * 127), Math.round(O.N[a + 1] * 127), Math.round(O.N[a + 2] * 127)); U.push(O.U[i * 2], O.U[i * 2 + 1]); for (let c = 0; c < 3; c++) C.push(Math.round(Math.min(1, O.T[a + c]) * 255)); } X.push(k); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(N), 3, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U), 2)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(C), 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(X), 1)); g.computeBoundingSphere(); g._shared = true;
    return g;
  }

  /* ---- THINNED TO WHAT ONE SEES. A corner goes onto a neighbour where the surface between them says nothing (Garland and
     Heckbert's error); the edges of a part, and the seams its sheet is cut along, only along themselves. The corners that stay
     are where they were, so the cloth stays on its picture. In passes, a pause after each. */
  function* thin(O, want, from) {
    const HOLD = from ? 60 : 14;                                                  // (few corners: they go to its hems first)
    let I = Int32Array.from(from || O.I); const nv = O.P.length / 3, P = O.P;
    const at = new Map(), rep = new Int32Array(nv), wedges = [];                 // the corners at one place
    for (let i = 0; i < nv; i++) { const k = Math.round(P[i * 3] * 5e3) + "," + Math.round(P[i * 3 + 1] * 5e3) + "," + Math.round(P[i * 3 + 2] * 5e3); let r = at.get(k); if (r === undefined) { r = wedges.length; at.set(k, r); wedges.push([]); } rep[i] = r; wedges[r].push(i); }
    yield;
    for (let pass = 0; pass < 24 && I.length / 3 > want; pass++) {
      const np = wedges.length, E = new Set(), key = function (a, b) { return a * 65536 + b; }, nt = I.length / 3;
      for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) E.add(key(I[i + k], I[i + (k + 1) % 3]));
      const next = new Map(), prev = new Map(), many = new Set();                    // the open edges, from corner to corner
      for (const e of E) { const a = Math.floor(e / 65536), b = e % 65536; if (E.has(key(b, a))) continue; if (next.has(a) || prev.has(b)) { many.add(rep[a]); many.add(rep[b]); } next.set(a, b); prev.set(b, a); }
      const live = new Uint8Array(nv); for (const i of I) live[i] = 1;
      const Q = new Float64Array(np * 10), fan = new Map();
      const plane = function (r, a, b, c, d, w) { const o = r * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
      const cross = function (a, b, c) { const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i], b = I[i + 1], c = I[i + 2], n = cross(a, b, c), l = Math.hypot(n[0], n[1], n[2]) || 1e-12, x = n[0] / l, y = n[1] / l, z = n[2] / l, d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]);
        for (const v of [a, b, c]) { plane(rep[v], x, y, z, d, l); let f = fan.get(rep[v]); if (!f) fan.set(rep[v], f = []); f.push(i); }
        for (let k = 0; k < 3; k++) { const p = I[i + k], q = I[i + (k + 1) % 3]; if (next.get(p) !== q || E.has(key(q, p))) continue; const ex = P[q * 3] - P[p * 3], ey = P[q * 3 + 1] - P[p * 3 + 1], ez = P[q * 3 + 2] - P[p * 3 + 2], el = Math.hypot(ex, ey, ez) || 1e-9; let sx = (ey * z - ez * y) / el, sy = (ez * x - ex * z) / el, sz = (ex * y - ey * x) / el; const sd = -(sx * P[p * 3] + sy * P[p * 3 + 1] + sz * P[p * 3 + 2]); plane(rep[p], sx, sy, sz, sd, el * el * HOLD); plane(rep[q], sx, sy, sz, sd, el * el * HOLD); }
      }
      yield;
      const cost = function (r, v) { const o = r * 10, x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; return Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]; };
      const C = [];
      for (const e of E) {
        const a = Math.floor(e / 65536), b = e % 65536, ra = rep[a], rb = rep[b]; if (ra === rb || many.has(ra)) continue;
        const W = wedges[ra].filter(function (w) { return live[w]; }), open = W.filter(function (w) { return next.has(w) || prev.has(w); }); let map;
        if (W.length === 1 && !open.length) map = [[a, b]];
        else {                                                                     // on an edge or a seam: every corner of it goes the same way along it
          map = []; for (const w of W) { const t = [next.get(w), prev.get(w)].filter(function (q) { return q !== undefined && rep[q] === rb; })[0]; if (t === undefined) { map = null; break; } map.push([w, t]); }
          if (!map || W.length > 2 || many.has(rb)) continue;
        }
        const nd = O.N[a * 3] * O.N[b * 3] + O.N[a * 3 + 1] * O.N[b * 3 + 1] + O.N[a * 3 + 2] * O.N[b * 3 + 2];
        C.push([cost(ra, b) + Math.max(0, 1 - nd) * 2e-7, ra, rb, map]);
      }
      C.sort(function (p, q) { return p[0] - q[0]; });
      yield;
      const lock = new Uint8Array(np), to = new Int32Array(nv); for (let i = 0; i < nv; i++) to[i] = i;
      let gone = 0; const most = nt - want, cap = C.length ? C[Math.min(C.length - 1, Math.floor(C.length * 0.45))][0] : 0;
      for (const c of C) {
        if (gone >= most || c[0] > cap && gone > most * 0.1) break; const ra = c[1], rb = c[2]; if (lock[ra] || lock[rb]) continue;
        let bad = false; const F = fan.get(ra) || [], v = c[3][0][1];
        for (const i of F) {                                                        // nothing may turn its back
          const t = [I[i], I[i + 1], I[i + 2]]; if (t.some(function (q) { return rep[q] === rb; })) continue;
          const n0 = cross(t[0], t[1], t[2]), m = t.map(function (q) { return rep[q] === ra ? v : q; }), n1 = cross(m[0], m[1], m[2]), l = Math.hypot(n0[0], n0[1], n0[2]) * Math.hypot(n1[0], n1[1], n1[2]);
          if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < l * 0.25) { bad = true; break; }
        }
        if (bad) continue;
        for (const m of c[3]) to[m[0]] = m[1]; lock[ra] = lock[rb] = 1; for (const i of F) for (let k = 0; k < 3; k++) lock[rep[I[i + k]]] = 1; gone += c[3].length > 1 || F.length < 5 ? 1 : 2;
      }
      if (!gone) break;
      const J = []; for (let i = 0; i < I.length; i += 3) { const a = to[I[i]], b = to[I[i + 1]], c = to[I[i + 2]]; if (rep[a] !== rep[b] && rep[b] !== rep[c] && rep[a] !== rep[c]) J.push(a, b, c); }
      I = Int32Array.from(J); yield;
    }
    return I;
  }

  // ---- THE RAIL -----------------------------------------------------------------
  function material(tex, sx, sy) {
    const m = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, alphaTest: 0.5 }); m.name = "hung clothes";
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = "attribute vec2 aCell;\n" + sh.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n\tvMapUv = vec2(aCell.x + uv.x * " + sx.toFixed(7) + ", 1.0 - aCell.y - uv.y * " + sy.toFixed(7) + ");");
    };
    m.customProgramCacheKey = function () { return "hung" + sx.toFixed(7) + sy.toFixed(7); };
    return CBZ.lookMat ? CBZ.lookMat(m) : m;                                       // (the light his own clothes are drawn in)
  }
  function Rail() { this.L = []; this.sets = []; this.cv = null; this.tex = null; this.mat = null; this.eye = null; this.meshes = []; }
  Rail.prototype.add = function (id, matrix, o) {
    const kind = kindOf(id), fold = !!(o && o.fold); if (!kind || fold && kind === "dress" || !fold && kind === "tie") return null;
    const h = { id: id, kind: kind, fold: fold, low: !!(o && o.low), M: matrix.clone(), on: true, near: !(o && o.low), x: matrix.elements[12], y: matrix.elements[13] - 0.5, z: matrix.elements[14] };
    this.L.push(h); return h;
  };
  Rail.prototype.buildSteps = function* (group) {
    // what each is cut like and painted with: he puts them all on, one after the other
    const R = this; if (!R.L.length || !CBZ.human || !CBZ.human.build) return;
    const cuts = new Map(), cells = new Map(), jobs = []; let col = 0, row = 0;
    for (const h of R.L) {
      const key = h.id + (h.fold ? " folded" : ""); h.cuts = cuts.get(key); h.cell = cells.get(h.id); if (h.cuts) continue;
      if (CBZ.charParts) yield* CBZ.charParts(function () { dressed(h.kind, h.id); });      // (what is new of it cut a piece at a time)
      const rig = dressed(h.kind, h.id); rig.group.updateMatrixWorld(true); const got = partsOf(rig, h.kind, h.fold);
      if (!h.cell) {                                                              // its sheet, lifted off him before anything else is put on
        if (col + got.wide > COLS) { col = 0; row++; } cells.set(h.id, h.cell = [col, row]); col += got.wide; if (col >= COLS) { col = 0; row++; }
        const c = document.createElement("canvas"); c.width = SQ * got.wide; c.height = CELL; const x = c.getContext("2d", { willReadFrequently: true }), done = {};
        for (const q of got.parts) {
          const im = q.map && q.map.image; if (!im || !im.width || done[q.on]) continue; done[q.on] = 1;
          if (q.on === 1) x.drawImage(im, 0, SQ, SQ / 2, STRIP); else x.drawImage(im, q.on === 9 ? SQ : 0, 0, SQ, SQ);
        }
        got.plain.forEach(function (p, i) { x.fillStyle = "#" + p.toString(16).padStart(6, "0"); x.fillRect(SQ * (0.5 + (i & 3) * 0.125), SQ + (i > 3 ? STRIP / 2 : 0), SQ / 8, STRIP / 2); });
        if (done[0]) unskin(x, c.width, SQ);
        jobs.push([c, h.cell]);
      }
      yield;
      cuts.set(key, h.cuts = yield* cutSteps(h.kind, got, h.fold)); yield;
    }
    const rows = row + (col ? 1 : 0) || 1, W = COLS * SQ, H = rows * CELL, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const x = cv.getContext("2d");
    for (const j of jobs) x.drawImage(j[0], j[1][0] * SQ, j[1][1] * CELL);
    R.tex = new THREE.CanvasTexture(cv); R.tex.anisotropy = 4; R.tex.name = "hung clothes";
    R.mat = material(R.tex, 1 / COLS, 1 / rows); yield;
    const by = new Map();
    for (const h of R.L) { h.at = [h.cell[0] / COLS, h.cell[1] / rows]; for (const c of h.cuts) { let s = by.get(c.key); if (!s) by.set(c.key, s = { cut: c, L: [] }); s.L.push(h); } }
    for (const s of by.values()) {
      s.M = [s.cut.fine, s.cut.plain].filter(Boolean).map(function (src) {
        const g = new THREE.BufferGeometry(); for (const a in src.attributes) g.setAttribute(a, src.attributes[a]); g.setIndex(src.index); g.boundingSphere = src.boundingSphere.clone();
        g.setAttribute("aCell", new THREE.InstancedBufferAttribute(new Float32Array(s.L.length * 2), 2));
        const m = new THREE.InstancedMesh(g, R.mat, s.L.length); m.name = "hung clothes"; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = false; m.receiveShadow = true; m.count = 0; m.matrixAutoUpdate = false; m.userData.noBatch = true; group.add(m); R.meshes.push(m); return m;
      });
      R.sets.push(s); yield;
    }
    hangers(R, group); R.lay();
  };
  /* ---- WHAT THEY HANG ON: the shaped wood and its steel hook, or two clips on a bar. One stays on the rail when its garment
     has gone. */
  const HANG = {};
  function hangerGeo(clip) {
    if (HANG[clip]) return HANG[clip];
    const P = [], C = [], c = new THREE.Color(), put = function (g, hex) { g = g.index ? g.toNonIndexed() : g; c.setHex(hex); for (let i = 0; i < g.attributes.position.count; i++) { P.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)); C.push(c.r, c.g, c.b); } g.dispose(); };
    const tube = function (pts, r, n, k, hex) { put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2] || 0); })), n, r, k), hex); };
    const hook = [[-0.016, -0.004], [-0.012, 0.012], [0, 0.0185], [0.012, 0.012], [0.0165, 0], [0.012, -0.013], [0.002, -0.022], [0, -0.034], [0, clip ? -0.07 : -0.085]].map(function (p) { return [0, p[1] - 0.006, p[0]]; });
    tube(hook, 0.0021, 12, 4, 0xb9bec4);
    if (clip) { tube([[-0.13, -0.07], [0.13, -0.07]], 0.0035, 1, 5, 0xb9bec4); for (const s of [-0.1, 0.1]) put(new THREE.BoxGeometry(0.026, 0.045, 0.03).translate(s, -0.085, 0), 0x25272b); }
    else {                                                                       // under the shoulders, a finger inside the cloth
      const w = [[0, -0.08, 0.004], [0.05, -0.084, 0.004], [0.1, -0.1, 0.002], [0.145, -0.125, -0.002], [0.17, -0.146, -0.008]];
      for (const s of [-1, 1]) for (let i = 0; i < w.length - 1; i++) { const a = w[i], b = w[i + 1], g = new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.004, 0.02, 0.016 + i * 0.005); g.rotateZ(s * Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate(s * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]); put(g, 0x7a5434); }
      tube([[-0.165, -0.15], [-0.15, -0.235], [0.15, -0.235], [0.165, -0.15]], 0.004, 10, 4, 0x7a5434);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); g._shared = true;
    return (HANG[clip] = g);
  }
  let WOOD = null;
  function hangers(R, group) {
    for (const clip of [0, 1]) {
      const L = R.L.filter(function (h) { return !h.fold && (h.kind === "trousers" ? 1 : 0) === clip; }); if (!L.length) continue;
      if (!WOOD) { WOOD = new THREE.MeshLambertMaterial({ vertexColors: true }); if (CBZ.lookMat) WOOD = CBZ.lookMat(WOOD); WOOD._shared = true; }
      const m = new THREE.InstancedMesh(hangerGeo(clip), WOOD, L.length); m.name = "hangers"; L.forEach(function (h, i) { m.setMatrixAt(i, h.kind === "dress" ? new THREE.Matrix4().makeScale(0.62, 1, 1).premultiply(h.M) : h.M); }); m.castShadow = false; m.matrixAutoUpdate = false; m.userData.noBatch = true; group.add(m); R.meshes.push(m);
    }
  }
  // his skin off a sheet: what the garment does not cover is not there
  function unskin(x, w, h) {
    let d; try { d = x.getImageData(0, 0, w, h); } catch (e) { return; }
    const a = d.data; let n = 0;
    for (let i = 0; i < a.length; i += 4) { const lo = Math.min(a[i], a[i + 2]), hi = Math.max(a[i], a[i + 2]); if (lo > 60 && a[i + 1] < lo * 0.42 && hi - lo < hi * 0.3) { a[i + 3] = 0; n++; } }
    if (n) x.putImageData(d, 0, 0);
  }
  Rail.prototype.lay = function () {
    for (const s of this.sets) {
      for (const m of s.M) m.count = 0;
      for (const h of s.L) if (h.on) { const m = s.M[h.near || !s.M[1] ? 0 : 1], c = m.geometry.attributes.aCell; c.array[m.count * 2] = h.at[0]; c.array[m.count * 2 + 1] = h.at[1]; m.setMatrixAt(m.count++, h.M); }
      for (const m of s.M) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aCell.needsUpdate = true; m.boundingSphere = null; }
    }
  };
  Rail.prototype.show = function (h, on) { if (h && h.on !== !!on) { h.on = !!on; if (this.sets.length) this.lay(); } };
  Rail.prototype.look = function (e) {
    let turn = false;
    for (const h of this.L) { const d = Math.hypot(h.x - e.x, h.y - e.y, h.z - e.z), n = d < (h.low ? NEAR * 0.42 : NEAR) + (h.near ? 0.4 : 0); if (n !== h.near) { h.near = n; turn = true; } }
    if (turn) this.lay();
  };
  Rail.prototype.dispose = function () {
    for (const m of this.meshes) { if (m.parent) m.parent.remove(m); m.dispose(); if (m.name !== "hangers") { const g = m.geometry; for (const a in g.attributes) if (a !== "aCell") g.deleteAttribute(a); g.setIndex(null); g.dispose(); }      // (the cut is every shop's)
    }
    if (this.tex) { if (CBZ.texDispose) CBZ.texDispose(this.tex, { own: true }); else this.tex.dispose(); } if (this.mat) this.mat.dispose(); this.L = []; this.sets = []; this.meshes = []; this.tex = this.mat = null;
  };
  CBZ.hungClothes = { kindOf: kindOf, rail: function () { return new Rail(); }, _cuts: CUTS };
})();
