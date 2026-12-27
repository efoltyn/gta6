/* ============================================================
   city/outfitter_goods.js: WHAT HANGS IN THE WESTERN STORE, and buying it.

   Everything on the shelves is the thing itself: the boots a leg wears, the
   hats a head wears, a shirt off the same body that puts it on you, the
   saddles of city/tackshop.js. Made when you come near, given back when you
   leave. You try a piece on, or take it off its rack, and pay the man at the
   counter (city/shopfloor.js: walk out with it and it is stolen).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, O = CBZ && CBZ.outfitter;
  if (!O || !THREE) return;
  const g = CBZ.game, PI = Math.PI, PHONE = CBZ.deviceClass === "phone", W = () => CBZ.westernWear, T = () => CBZ.tackShop, SF = () => CBZ.shopFloor, FY = O.FY, usd = O.usd, hash = O.kit.hash;
  const note = (s, t) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 2); };

  /* ---- MANY THINGS IN TWO MESHES. What is painted on a 256 square goes on one sheet of them; the rest
     keeps its colour on its corners. ------------------------------------------- */
  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _nm = new THREE.Matrix3(), _c = new THREE.Color();
  function Bin(cols, rows) { this.c = { p: [], n: [], c: [], i: [] }; this.t = { p: [], n: [], u: [], i: [] }; this.cols = cols; this.rows = rows; this.cells = new Map(); this.cv = document.createElement("canvas"); this.cv.width = cols * 256; this.cv.height = rows * 256; }
  Bin.prototype.cell = function (map) { let k = this.cells.get(map.uuid); if (k == null) { k = this.cells.size; if (k >= this.cols * this.rows) return -1; this.cells.set(map.uuid, k); const im = map.image; if (im) { try { const X = this.cv.getContext("2d"); X.fillStyle = "#4b3a2c"; X.fillRect(k % this.cols * 256, Math.floor(k / this.cols) * 256, 256, 256); X.drawImage(im, k % this.cols * 256, Math.floor(k / this.cols) * 256, 256, 256); } catch (e) {} } } return k; };
  // `at`: where it goes; `want(mesh)`: which of its parts
  Bin.prototype.add = function (obj, at, want, keep) {
    obj.updateMatrixWorld(true); const self = this;
    (function walk(o) {
      if (!o.visible) return; if (o.isMesh && (!want || want(o))) self.mesh(o, at, keep); for (const k of o.children) walk(k);
    })(obj);
  };
  Bin.prototype.mesh = function (o, at, keep) {
    const G = o.geometry, P = G.attributes.position, N = G.attributes.normal, mat = Array.isArray(o.material) ? o.material[0] : o.material, map = mat.map && G.attributes.uv && mat.map.image && mat.map.image.width === 256 && mat.map.image.height === 256 ? mat.map : null, k = map ? this.cell(map) : -1, B = k >= 0 ? this.t : this.c, b = B.p.length / 3; if (!P) return;
    _m.multiplyMatrices(at, o.matrixWorld); _nm.getNormalMatrix(_m); const flip = _m.determinant() < 0, C = mat.vertexColors && G.attributes.color, U = G.attributes.uv; _c.copy(mat.color || _c.set(0xffffff));
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m); B.p.push(_v.x, _v.y, _v.z); if (N) _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); else _n.set(0, 1, 0); B.n.push(_n.x, _n.y, _n.z);
      if (k >= 0) { const u = Math.min(.998, Math.max(.002, U.getX(i))), v = Math.min(.998, Math.max(.002, U.getY(i))); B.u.push((k % this.cols + u) / this.cols, 1 - (Math.floor(k / this.cols) + 1 - v) / this.rows); }
      else B.c.push(_c.r * (C ? C.getX(i) : 1), _c.g * (C ? C.getY(i) : 1), _c.b * (C ? C.getZ(i) : 1));
    }
    const I = G.index, n = I ? I.count : P.count, X = (j) => b + (I ? I.getX(j) : j), y = (j) => B.p[X(j) * 3 + 1]; for (let j = 0; j < n; j += 3) if (keep && !(y(j) < keep && y(j + 1) < keep && y(j + 2) < keep)) continue; else if (flip) B.i.push(X(j), X(j + 2), X(j + 1)); else B.i.push(X(j), X(j + 1), X(j + 2));
  };
  Bin.prototype.build = function (group) {
    const make = (B, more, mat) => { if (!B.i.length) return; const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(B.p, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(B.n, 3)); if (more === "u") G.setAttribute("uv", new THREE.Float32BufferAttribute(B.u, 2)); else G.setAttribute("color", new THREE.Float32BufferAttribute(B.c, 3)); G.setIndex(B.i); const m = new THREE.Mesh(G, mat); m.castShadow = !PHONE; m.receiveShadow = true; group.add(m); };
    make(this.c, "c", new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); const tx = new THREE.CanvasTexture(this.cv); tx.anisotropy = 4; make(this.t, "u", new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide }));
  };
  const at = (x, y, z, ry, sx, sy, sz, rx, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, "YXZ")), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
  const cubeG = new THREE.BoxGeometry(1, 1, 1), cylG = new THREE.CylinderGeometry(1, 1, 1, 14), torG = new THREE.TorusGeometry(1, .12, 5, 24), hookG = new THREE.TorusGeometry(1, .14, 4, 12), ringG = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
  const solid = {}, paint = (hex) => solid[hex] || (solid[hex] = new THREE.MeshLambertMaterial({ color: hex }));
  function shape(B, G, hex, M) { const m = new THREE.Mesh(G, paint(hex)); m.matrixAutoUpdate = false; m.updateMatrixWorld(true); B.mesh(m, M); }
  const cube = (B, hex, x, y, z, w, h, d, ry, rx, rz) => shape(B, cubeG, hex, at(x, y, z, ry, w, h, d, rx, rz)), cyl = (B, hex, x, y, z, r, h, rx, rz, ry) => shape(B, cylG, hex, at(x, y, z, ry, r, h, r, rx, rz));
  const mul = (hex, k) => { const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return f(hex >> 16 & 255) << 16 | f(hex >> 8 & 255) << 8 | f(hex & 255); };

  // a body to hang clothes on: ours, dressed, its own parts left out when only the clothes are wanted
  const FORM = 0xd8cdb8;
  function dressed(rec, f, whole) {
    const H = CBZ.human && CBZ.human.build; if (!H) return null; const ch = H({ build: f ? "f" : "m", physique: whole ? "average" : "slim", skin: FORM, hair: FORM, eye: FORM, legs: 0x39414f, torso: 0xf1f2ec, collar: 0xf1f2ec, arms: 0xf1f2ec, shoes: 0x2b2b2b }); CBZ.cityRecolorRig(ch, rec.colors, rec);
    const P = ch.parts || {}; if (P.la) { P.la.rotation.z = whole ? .1 : .05; P.ra.rotation.z = -(whole ? .1 : .05); if (whole && P.ra.userData.low) P.ra.userData.low.rotation.x = -.7; } ch.group.updateMatrixWorld(true); return ch;
  }
  const under = (o, p) => { for (; o; o = o.parent) if (o === p) return true; return false; };
  // which meshes of that body are the shirt, the jacket, the waistcoat, the chaps
  function clothesOf(ch, piece) {
    const P = ch.parts || {}, leg = (o) => under(o, P.ll) || under(o, P.rl), box = new THREE.Box3(), mid = (o) => { box.setFromObject(o); return (box.min.y + box.max.y) / 2; }, kitOnly = piece.slot === "chaps" || (piece.slot === "jacket" && !piece.western.jkt);
    return (o) => { if (/^(hand|head|shoe|hair|eye|face|lid|lip|hat)/i.test(o.name || "") || under(o, ch.head) || /headwear/.test((o.parent && o.parent.name) || "")) return false; if (piece.slot === "chaps") return o.name === "chaps"; if (leg(o)) return false; if (o.name === "worn-kit") return true; if (kitOnly) return false; const m = o.material && o.material.map; if (o.name === "cuff" || o.name === "sleeve-head") return true; return !!(m && m.image && m.image.width === 256) && (under(o, P.la) || under(o, P.ra) || mid(o) > 1.02); };
  }
  function hang(B, piece, x, y, z, ry) {
    const rec = W().look([piece.id]); rec.worn = (rec.worn || "").split("+").filter((s) => !/belt|buckle/.test(s)).join("+"); if (piece.slot === "chaps") rec.colors.legs = 0x222222;
    const ch = dressed(rec, false, false); if (!ch) return; const want = clothesOf(ch, piece), bb = new THREE.Box3(), one = new THREE.Box3(); ch.group.traverse((o) => { if (o.isMesh && o.visible && want(o)) bb.union(one.setFromObject(o)); });
    const M = at(x, y, z, ry).multiply(new THREE.Matrix4().makeScale(1, 1, piece.slot === "chaps" ? .5 : .62)).multiply(new THREE.Matrix4().makeTranslation(0, -bb.max.y, -(bb.min.z + bb.max.z) / 2)); B.add(ch.group, M, want);
    // a shirt has a tail (on the body it is tucked in): the band at its foot again, lower
    if (piece.slot === "shirt") { const foot = y - (bb.max.y - bb.min.y), arm = (o) => under(o, ch.parts.la) || under(o, ch.parts.ra); let low = 9; const tb = new THREE.Box3(); ch.group.traverse((o) => { if (o.isMesh && o.visible && want(o) && !arm(o) && o.name !== "cuff" && o.name !== "sleeve-head") low = Math.min(low, tb.setFromObject(o).min.y); }); const hem = y - (bb.max.y - low), D = .17; if (hem > foot - 1) for (let i = 1; i < 2; i++) B.add(ch.group, new THREE.Matrix4().makeTranslation(0, -D * i * .92, 0).multiply(at(x, 0, z, 0, 1 + .02 * i, 1, 1 + .02 * i)).multiply(at(-x, 0, -z)).multiply(M), (o) => want(o) && !arm(o) && o.name !== "cuff" && o.name !== "sleeve-head", hem + D - D * i * .92 + .012); }
    // the hanger in it
    if (piece.slot !== "chaps") { const c = Math.cos(ry), s = Math.sin(ry); shape(B, hookG, 0xb9bdc2, at(x, y + .075, z, ry, .022, .022, .022)); cyl(B, 0xb9bdc2, x, y + .02, z, .0028, .07); for (const k of [-1, 1]) cube(B, 0x6b4a2e, x + c * k * .085, y - .055, z - s * k * .085, .18, .022, .03, ry, 0, -k * .28); }
    return bb.max.y - bb.min.y;
  }
  // the others of its kind behind it, seen from the edge: cloth hanging in folds, a sleeve, a hook over the rail
  const edgeG = (() => { const P = [], I = [], S = 16, R = [[0, .012, .05], [-.03, .028, .12], [-.09, .036, .20], [-.3, .034, .215], [-.55, .038, .22], [-.78, .044, .228]]; R.forEach(([y, a, b], j) => { for (let i = 0; i < S; i++) { const t = i / S * PI * 2, f = 1 + .16 * Math.sin(t * 5 + j) * (j / 5); P.push(Math.cos(t) * a * f, y, Math.sin(t) * b); if (j) { const q = (i + 1) % S, A = (j - 1) * S + i, D = (j - 1) * S + q; I.push(A, D, j * S + i, D, j * S + q, j * S + i); } } }); const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); return G; })();
  function edge(B, piece, x, y, z, k) {
    const w = piece.western, sh = w.shirt, hex = piece.color, sl = w.jkt || sh ? sh && sh.accent && sh.plaid ? mul(hex, .8) : hex : 0; shape(B, edgeG, mul(hex, .9 + .12 * hash(k, x)), at(x, y, z, (hash(k, 3) - .5) * .16)); if (sl) for (const s of [-1, 1]) { const M = at(x + .012 * s, y - .34, z + .15 * s, 0, .034, .6, .055, s * .06); shape(B, cylG, mul(sl, .82 + .1 * hash(k, 8)), M); cube(B, sh && sh.yoke ? sh.yoke : mul(hex, .7), x + .012 * s, y - .635, z + .168 * s, .062, .05, .1); }
    shape(B, hookG, 0xb9bdc2, at(x, y + .05, z, PI / 2, .02)); cyl(B, 0xb9bdc2, x, y + .01, z, .0028, .05); if (sh && sh.plaid) for (let i = 0; i < 5; i++) shape(B, ringG, sh.accent, at(x, y - .16 - i * .13, z, 0, .04 + .001 * i, .012, .226));
  }
  // jeans folded in three with the pocket up: stitched, a leather patch
  function jeans(B, hex, x, y, z, n, ry) {
    const c = Math.cos(ry), s = Math.sin(ry), L = (k, lx, ly, lz, w, h, d) => cube(B, k, x + lx * c + lz * s, y + ly, z - lx * s + lz * c, w, h, d, ry);
    for (let i = 0; i < n; i++) { const Y = i * .046 + .023, k = mul(hex, .92 + .14 * hash(i, x)); L(k, 0, Y, 0, .29, .04, .36); L(mul(k, .72), 0, Y, 0, .284, .006, .366); const M = at(x + s * -.18, y + Y, z + c * -.18, ry, .02, .285, .02, 0, PI / 2); shape(B, cylG, k, M); }
    const t = n * .046 + .001; for (const q of [-1, 1]) { L(mul(hex, 1.1), q * .068, t, .02, .11, .006, .13); L(0xc98a3a, q * .068, t + .0035, -.036, .1, .002, .004); for (const e of [-.05, .05]) L(0xc98a3a, q * .068 + e, t + .0035, .02, .003, .002, .115); L(0xc98a3a, q * .068, t + .0035, .076, .1, .002, .004); } L(0x8a5a34, .08, t + .003, -.13, .075, .005, .05); L(mul(hex, .8), 0, t, -.15, .29, .008, .035);
  }
  function rag(B, hex, x, y, z, n) { for (let i = 0; i < n; i++) cube(B, mul(hex, .9 + .15 * hash(i, 2)), x, y + .006 + i * .012, z, .2, .011, .2, (hash(i, x) - .5) * .12); const t = y + n * .012 + .002; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const e = i % 3 && j % 3; cube(B, e ? 0xf0ead8 : 0x17181c, x - .072 + i * .048, t, z - .072 + j * .048, e ? .012 : .02, .002, e ? .012 : .02, PI / 4); } }
  function belt(B, p, x, y, z) {
    for (let i = 0; i < 4; i++) { const r = .062 + i * .011; shape(B, new THREE.CylinderGeometry(r, r, .038, 26, 1, true, i * .6, 5.9), p.color, at(x, y + .02, z)); } const big = /trophy|gold/.test(p.id), hex = /gold/.test(p.id) ? 0xd9a93c : 0xc9ced4; shape(B, cylG, hex, at(x, y + .03, z + .112, 0, big ? .052 : .034, .006, big ? .038 : .026, PI / 2 - .25)); shape(B, torG, /gold/.test(p.id) ? 0xf0cf74 : 0xe8c25a, at(x, y + .031, z + .116, 0, big ? .05 : .032, big ? .036 : .024, .03, -.25)); if (big) cube(B, 0xe8c25a, x, y + .033, z + .119, .022, .022, .003, 0, -.25, PI / 4);
  }

  /* ---- THE SHELVES, ONE STOP AT A TIME (local frame of the store) -------------- */
  function* fill(S) {
    const F = S.F, G = S.group = new THREE.Group(); G.name = "outfitter goods"; G.userData.dynamic = true; G.position.set(F.ox, F.oy, F.oz); G.rotation.y = F.ry; G.visible = false; S.root.add(G); S.slots = [];
    const B = new Bin(5, 5), tired = CBZ.pacer ? CBZ.pacer(3) : () => false, slot = (o, x, y, z, ar) => { const p = S.P(x, z); S.slots.push(Object.assign({ S, x: p.x, y: F.oy + y, z: p.z, ay: F.oy + y, ar: ar || .3 }, o)); };
    const wear = (p) => ({ kind: "wear", id: p.id, piece: p, label: p.label, price: p.price }), tack = (id) => { const I = T().ITEMS[id]; return { kind: "tack", id, piece: I, label: I.name || I.label, price: I.price }; };
    const many = (src, L) => { src.updateMatrixWorld(true); src.traverse((o) => { if (!o.isMesh || !o.visible) return; const m = new THREE.InstancedMesh(o.geometry, o.material, L.length); L.forEach((q, i) => m.setMatrixAt(i, _m.multiplyMatrices(q, o.matrixWorld))); m.castShadow = !PHONE; m.receiveShadow = true; m.computeBoundingSphere(); m.userData.lent = true; G.add(m); }); };
    // ---- boots
    const Fw = CBZ.footwear; if (Fw) {
      const L = W().list("feet"), dim = { W: .098, H: .112, D: .15 }; { const ch = dressed(W().look(["boot_roper"]), false, true), f = ch && ch.parts.ll.userData.foot; if (f && f.userData.dims) Object.assign(dim, { W: f.userData.dims.W, H: f.userData.dims.H, D: f.userData.dims.D }); }
      for (let i = 0; i < L.length; i++) {
        const p = L[i], q = Fw.geometry(p.western.boot, 1, 0), x0 = -16.85 + i * 1.5, boot = new THREE.Group(), add = (geo, hex) => { if (geo) boot.add(new THREE.Mesh(geo, typeof hex === "number" ? paint(hex) : hex)); }; add(q.upper, p.western.hex); add(q.trim, q.trimColor); if (q.art) add(q.art, CBZ.wornKit ? CBZ.wornKit.material(true, null) : paint(0xffffff)); boot.scale.set(dim.W * .8, dim.H * .84, dim.D * .88);
        q.upper.computeBoundingBox(); const lo = q.upper.boundingBox.min.y * dim.H * .84, hi = q.upper.boundingBox.max.y * dim.H * .84;
        for (const [y, n] of [[1.14, 2], [1.64, 2]]) for (let k = 0; k < n; k++) for (const s of [-1, 1]) { const x = x0 + (k - .5) * .66 + s * .085; B.add(boot, at(x, FY + y - lo, 1.52, PI + s * .1 + (k ? -.25 : .25))); cyl(B, 0x17110c, x, FY + y - lo + hi - .06, 1.55, .045, .004); }
        for (const [y, n] of [[.14, 3], [.64, 3], [2.14, 2]]) for (let k = 0; k < 3; k++) for (let j = 0; j < n; j++) { const x = x0 - .45 + k * .45; cube(B, hash(i, k) > .4 ? 0xb99a68 : 0x9a3a2c, x, FY + y + .07 + j * .142, 1.6, .4, .135, .34, (hash(j, k + i) - .5) * .05); cube(B, 0xf0ead8, x, FY + y + .07 + j * .142, 1.6 - .173, .12, .06, .004); }
        slot(wear(p), x0, FY + 1.5, 1.5, .5); if (tired()) { yield; tired(true); }
      }
    }
    // ---- hats
    const HW = CBZ.headwear; if (HW) { const L = W().list("hat"); for (let i = 0; i < L.length; i++) { const p = L[i], [kind, variant] = p.western.hat.split(":"), h = HW.build(kind, { variant, color: p.color, accent: p.western.accent }); if (!h) continue; const bb = new THREE.Box3().setFromObject(h), z = -11.65 + i * .93, L2 = []; for (const [y, n] of [[.85, 1], [1.52, 1], [2.2, 1]]) for (let k = 0; k < n; k++) L2.push(at(-19.62, FY + y - bb.min.y * .92, z, PI / 2 + (hash(i, y) - .5) * .5, .92)); many(h, L2); slot(wear(p), -19.6, FY + 1.65, z, .4); if (tired()) { yield; tired(true); } } }
    // ---- shirts toward the door, jackets behind them; more of each on the rail
    for (const [side, L, step, x0] of [[-1, W().list("shirt"), 1.2, -14.8], [1, W().list("jacket"), 1.34, -14.7]]) for (let i = 0; i < L.length; i++) {
      const p = L[i], x = x0 + i * step, z = -6.4 + side * .3; hang(B, p, x, FY + 1.8, z + side * .1, side < 0 ? PI : 0); if (tired()) { yield; tired(true); }
      if (i < L.length - 1) for (let k = 0; k < (PHONE ? 3 : 5); k++) edge(B, L[k < 3 ? i : i + 1], x + step / 2 - .17 + k * .085, FY + 1.8, z, k + i * 7); slot(wear(p), x, FY + 1.4, z + side * .2, .4);
    }
    { const L = W().list("chaps"); for (let i = 0; i < L.length; i++) { const x = -4.8 + i * .95 + .47; hang(B, L[i], x, FY + 2.16, 1.7, PI); slot(wear(L[i]), x, FY + 1.7, 1.6, .4); if (tired()) { yield; tired(true); } } }
    // ---- the tables: jeans on one, bandanas, belts and small things on the other
    { const L = W().list("legs"); L.forEach((p, i) => { const x = -15.3 + i * .55; jeans(B, p.color, x, FY + .85, -10.42, 6, PI + (hash(i, 1) - .5) * .08); jeans(B, p.color, x, FY + .85, -9.94, 4, PI + (hash(i, 2) - .5) * .08); jeans(B, p.color, x, FY + .42, -10.2, 5, PI); slot(wear(p), x, FY + 1, -10.4, .28); }); }
    { const L = W().list("neck"); L.forEach((p, i) => { const x = -7.7 + i * .36; rag(B, p.color, x, FY + .85, -10.4, 9); rag(B, p.color, x, FY + .85, -10.06, 6); slot(wear(p), x, FY + .95, -10.4, .2); }); const M = W().list("belt"); M.forEach((p, i) => { const x = -6.5 + i * .36; belt(B, p, x, FY + .85, -10.44); belt(B, p, x, FY + .85, -10.12); slot(wear(p), x, FY + .92, -10.4, .2); }); }
    yield; tired(true);
    // ---- saddles, bridles, blankets
    const Tk = T(); if (Tk) {
      Tk.list("saddle").slice(0, 8).forEach((I, i) => { const z = -11.9 + Math.floor(i / 2) * 1.36, y = i % 2 ? .62 : 1.62, m = Tk.saddleMesh(I.id); m.position.set(-.74, FY + y + .17, z); m.rotation.y = PI; G.add(m); slot(tack(I.id), -.85, FY + y + .35, z, .45); });
      Tk.list("bridle").forEach((I, i) => { const z = -5.02 + i * .42, m = Tk.bridleMesh(I.id); m.position.set(-.43, FY + 2.62, z); m.rotation.y = PI; G.add(m); cyl(B, 0x6b4a2e, -.33, FY + 2.6, z, .028, .36, 0, PI / 2); slot(tack(I.id), -.25, FY + 2.2, z, .25); });
      Tk.list("pad").forEach((I, i) => { const y = [.52, .97, 1.42][Math.floor(i / 2)], z = -4.75 + (i % 2) * .7; for (let k = 0; k < 3; k++) { const m = Tk.foldMesh(I.id, .5, .085, .42); m.position.set(-.46, FY + y + .002 + k * .09, z); m.rotation.y = -PI / 2; G.add(m); } slot(tack(I.id), -.5, FY + y + .15, z, .3); });
    }
    yield; tired(true);
    // ---- lariats coiled on their pegs
    [[-6.72, 2.45, 0xd9cda8], [-6.12, 2.45, 0x4d6b4a], [-6.72, 1.7, 0xb9a06a], [-6.12, 1.7, 0xa8482f]].forEach(([z, y, hex], k) => { cyl(B, 0x6b4a2e, -.22, FY + y, z, .022, .16, 0, PI / 2); for (let i = 0; i < 6; i++) shape(B, new THREE.TorusGeometry(.19 + .016 * hash(i, k), .0095, 5, 26), hex, at(-.17 - (i % 3) * .02, FY + y - .19 - .012 * hash(i, k + 9), z + .018 * (hash(k, i) - .5), PI / 2 + .05 * (hash(i, k + 4) - .5), 1, 1.12, 1)); });
    // ---- the plaster horse in the middle of the floor, with the best of it on
    if (CBZ.horses && CBZ.beastBodies && !PHONE) { const H = CBZ.horses.make({ breed: "quarter", coat: "palomino", seed: 4, sex: "gelding", tack: { saddle: "saddle_parade", pad: "pad_wool", bridle: "bridle_show" } }); if (H) { H.drive(.016, { x: -11, y: FY + .22, z: -2.9, heading: PI, ground: null }); H.group.traverse((o) => { o.userData.lent = true; }); G.add(H.group); S.statue = H; } }
    // ---- feed by the rack, brushes on the counter, rope behind it
    for (let i = 0; i < 7; i++) { const M = at(-.75 + (i % 2) * .04, FY + .1 + Math.floor(i / 2) * .19, -2.9 + (i % 2 - .5) * .1, .06 * (i % 3), .62, .17, .4); cube(B, i % 3 ? 0xd9c9a0 : 0xcdb98a, 0, 0, 0, .001, .001, .001); shape(B, new THREE.SphereGeometry(.62, 14, 8), i % 3 ? 0xd9c9a0 : 0xcdb98a, M); } cube(B, 0x9a3a2c, -.75, FY + .77, -2.9, .3, .005, .2); slot({ kind: "goods", id: "Oats", label: "Oats", price: 14 }, -.8, FY + .7, -2.9, .4);
    cube(B, 0x8a5a34, -3.2, FY + 1.1, -1.72, .16, .035, .07, .3); cube(B, 0xe9ddbd, -3.2, FY + 1.075, -1.72, .15, .035, .062, .3); cube(B, 0x8a5a34, -3.36, FY + 1.1, -1.6, .16, .035, .07, -.4); slot({ kind: "goods", id: "Dandy Brush", label: "Dandy Brush", price: 16 }, -3.25, FY + 1.1, -1.7, .2);
    for (let i = 0; i < 9; i++) cube(B, 0xf4f1e8, -4.95 + (i % 3) * .022, FY + 1.075 + Math.floor(i / 3) * .021, -1.72, .02, .02, .02, .1 * i); slot({ kind: "goods", id: "Sugar Cube", label: "Sugar Cube", price: 1 }, -4.93, FY + 1.1, -1.72, .15);
    { const L = W().list("belt"); for (let i = 0; i < 4; i++) { const p = L[i]; shape(B, cylG, /gold/.test(p.id) ? 0xd9a93c : 0xc9ced4, at(-4.95 + i * .5, FY + .6, -1.99, 0, .055, .006, .04, 1.2)); } }
    for (let i = 0; i < 5; i++) shape(B, torG, 0xc9b182, at(-.24, FY + 2.35 - i * .02, -2.6 + i * .012, PI / 2, .19 + .008 * i, .24 + .008 * i, .19));
    // ---- the forms in the windows, dressed from head to foot
    const FITS = [["snap_red_plaid", "jean_starch", "vest_leather", "belt_trophy", "boot_stitch", "silver"], ["snap_rose", "jean_black", "belt_gold", "boot_rose", "black", "chaps_bat"], ["snap_turq", "jean_dark", "fringe", "belt_tooled", "boot_red", "straw_open"], ["snap_white", "jean_dark", "duster", "belt_tooled", "boot_croc", "gus", "rag_red"]];
    const N = PHONE ? 2 : 4; for (let i = 0; i < N; i++) { const x = [-16.7, -4, -14.6, -5.5][i], ch = dressed(W().look(FITS[i]), i === 1, true); if (!ch) continue; const hats = []; ch.group.traverse((o) => { if (/^headwear/.test(o.name)) hats.push(o); }); B.add(ch.group, at(x, FY + .42, -13.2, PI + [.25, -.2, -.25, .3][i]), (o) => !/^(eye|lid|lash|lip|mouth|teeth|hat|far)/.test(o.name || "") && !(ch.skinSlots && ch.skinSlots.hair || []).includes(o) && !under(o, ch.face)); cyl(B, 0x2a2c30, x, FY + .425, -13.2, .24, .02); for (const h of hats) { const M = at(x, FY + .42, -13.2, PI + [.25, -.2, -.25, .3][i]); many(h, [M]); } if (tired()) { yield; tired(true); } }
    B.build(G); G.updateMatrixWorld(true);
    // ---- the price on a small card before every piece; the mirror, the counter, hay outside
    tags(S, G); slot({ kind: "mirror", label: "Mirror" }, -19.6, FY + 1.4, -3.2, .7); slot({ kind: "till", label: "Counter" }, -2.6, FY + 1.1, -1.9, .5); slot({ kind: "goods", id: "Hay", label: "Hay", price: 9 }, 12.4, .9, -17, .8); slot({ kind: "goods", id: "Carrot", label: "Carrot", price: 1 }, -1.5, 1.05, -14.6, .4);
  }
  // one sheet of price cards
  function tags(S, G) {
    const L = S.slots.filter((s) => s.kind === "wear" || s.kind === "tack"), B = O.kit.Boards(1024, 512), x = B.x, w = 128, h = 64; L.forEach((s, i) => {
      const X = i % 8 * w, Y = Math.floor(i / 8) * h; x.fillStyle = "#f2ead6"; x.fillRect(X, Y, w, h); x.fillStyle = "#7a2320"; x.fillRect(X, Y, w, 7); O.kit.letter(x, usd(s.price), X + w / 2, Y + 38, w - 12, 36, "#2a1c12");
      const F = S.F, dx = s.x - F.ox, dz = s.z - F.oz, lx = dx * F.c - dz * F.s, lz = dx * F.s + dz * F.c, r = [X, Y, w, h], q = (a, b, c, yaw, k) => B.quad(a, b, c, .13 * (k || 1), .065 * (k || 1), yaw, r), p = s.piece.slot;
      if (p === "feet") q(lx, FY + 1.1, 1.325, PI); else if (p === "hat") q(-19.495, FY + 1.48, lz, PI / 2); else if (p === "shirt") q(lx + .2, FY + 1.95, -6.73, PI, 1.1); else if (p === "jacket") q(lx + .2, FY + 1.95, -6.07, 0, 1.1); else if (p === "chaps") q(lx, FY + 2.28, 1.8, PI); else if (p === "legs" || p === "neck" || p === "belt") q(lx, FY + .81, -10.785, PI, .9); else if (p === "saddle") q(-1.23, s.y - F.oy - .3, lz + .32, -PI / 2, 1.2); else if (p === "bridle") q(-.12, FY + 1.95, lz, -PI / 2); else q(-.745, s.y - F.oy - .17, lz, -PI / 2);
    }); G.add(B.mesh(0));
  }
  function empty(S) { if (S.making) S.making.drop(); const G = S.group; S.group = null; S.dressed = false; S.slots = []; if (S.till) { S.till.dropAll(); wearing(S); } if (!G) return; if (G.parent) G.parent.remove(G); G.traverse((o) => { if (!o.isMesh) return; if (o.isInstancedMesh) { o.dispose(); return; } if (o.parent === G && !o.geometry._shared) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); }

  /* ---- IN YOUR HANDS, NOT PAID ------------------------------------------------ */
  function till(S) {
    if (S.till || !SF()) return S.till; const F = S.F, L = O.ROOM, loc = (x, z) => { const dx = x - F.ox, dz = z - F.oz; return [dx * F.c - dz * F.s, dx * F.s + dz * F.c]; };
    S.till = SF().till({ clerk: SF().cityClerk(S.lot), where: CBZ.cityPlaceKey ? CBZ.cityPlaceKey(S.lot) : "city", inStore: (x, z) => { const [a, b] = loc(x, z); return a > L.X0 - .6 && a < L.X1 + .6 && b > L.Z0 - 1 && b < L.Z1 + .6; }, nearDoor: (x, z) => { const [a, b] = loc(x, z); return Math.abs(a - L.DX) < 2.4 && b < L.Z0 + 2.4; }, behind: (x, z) => { const [a, b] = loc(x, z); return a > -5.2 && a < -.2 && b > -1.2; } }); return S.till;
  }
  const holding = (S, id) => S.till && S.till.held.find((h) => h.id === id), owns = (s) => s.kind === "wear" ? !!(CBZ.cityOwnsItem && CBZ.cityOwnsItem(s.id)) : 0;
  function wearing(S) { if (CBZ.cityTrialGarments) CBZ.cityTrialGarments(S.till ? S.till.held.filter((h) => h.wear).map((h) => h.id) : null); }
  const worn = (id) => { const f = CBZ.cityFitGet && CBZ.cityFitGet(); return !!(f && f.items && f.items.includes(id)); };
  function take(s) {
    const S = s.S, t = till(S); if (!t || holding(S, s.id)) return; const wear = s.kind === "wear";
    if (wear) for (const h of t.held.slice()) if (h.wear && h.of === s.piece.slot) t.release(h);
    if (t.held.length >= 8) return note("Your hands are full.");
    t.hold({ id: s.id, name: s.label, wear, of: s.piece.slot, slot: s.id, price: s.price, hot: false, onPay: () => own(s), onSteal: () => own(s) }); wearing(S); if (CBZ.sfx) CBZ.sfx(wear ? "cloth" : "pickup");
  }
  function own(s) { if (s.kind === "wear") { if (CBZ.cityGrantItem) CBZ.cityGrantItem(s.id); if (CBZ.cityWear) CBZ.cityWear(s.id); } else { CBZ.stable.stow(s.id, 1); CBZ.stable.keep(); } }
  function back(s) { const h = holding(s.S, s.id); if (h) { s.S.till.release(h); wearing(s.S); } }
  function pay(S) { const t = till(S); if (!t || !t.held.length) return; const L = t.held.slice(), n = t.total(), nobody = !t.clerk || !t.clerk.body(); if (!t.pay(nobody)) return; if (CBZ.cityTrialGarments) CBZ.cityTrialGarments(null); note("Paid " + usd(n) + "." + (L.some((h) => !h.wear) ? " The tack is in your tack room." : ""), 2.6); if (CBZ.cityWorldCommit) CBZ.cityWorldCommit(); }
  function goods(s) { const E = CBZ.cityEcon; if (!CBZ.stable.pay(s.price)) return note("You need " + usd(s.price) + "."); if (E && E.add) E.add(s.id, 1); else { g.cityInv = g.cityInv || {}; g.cityInv[s.id] = (g.cityInv[s.id] || 0) + 1; } if (CBZ.sfx) CBZ.sfx("coin"); note(s.label + " " + usd(s.price), 1.4); }

  let slow = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(46.97, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; wire();
    for (const S of O.shops()) if (S.till && S.till.held.length) { const n = S.till.held.length; S.till.tick(dt); if (S.till.held.length !== n) wearing(S); }
    slow -= dt; if (slow > 0) return; slow = .3; const P = CBZ.player.pos;
    for (const S of O.shops()) {
      const d = Math.hypot(P.x - S.cx, P.z - S.cz); if (d > (S.group ? 75 : 48)) { if (S.group) empty(S); continue; }
      if (!S.group) { S.off = Math.max(0, d - 12); stock(S); } if (S.group && S.dressed) S.group.visible = true;
    }
  });
  function stock(S, now) { if (!SF() || !W() || !CBZ.human) return; if (!S.clear) S.clear = () => empty(S); till(S); SF().stand(S, fill, now); }
  if (SF()) SF().part(O.shops, stock);          // (its window waits for it, and who is set down in there finds it full)
  let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerFixtures) return; wired = true; const L = [], asIs = (s) => { const V = CBZ.cityVerbWord; if (V && V.keep) V.keep(s); return s; }, shop = (s) => s.kind === "wear" || s.kind === "tack", have = (s) => s.kind === "tack" ? CBZ.stable.room()[s.id] | 0 : 0;
    I.registerFixtures({ id: "outfitter", kind: "outfitter", prio: 9, thumb: true,
      list: (c, x, z) => { L.length = 0; for (const S of O.shops()) if (S.dressed && Math.hypot(S.cx - x, S.cz - z) < 30) for (const s of S.slots) if (Math.hypot(s.x - x, s.z - z) < 4) L.push(s); return L.length ? L : null; },
      reach: (s) => (s.kind === "till" ? 2.8 : s.kind === "goods" ? 2.6 : 3), dot: (s) => (s.kind === "till" ? .5 : .86),
      name: (s) => s.kind === "till" ? (s.S.till && s.S.till.held.length ? "Counter" : "") : s.kind === "mirror" ? "Mirror" : s.label + (owns(s) ? "" : "  " + usd(s.price)) + (have(s) ? "  (you have " + have(s) + ")" : ""),
      verbs: [
        { id: "west-wear", slot: "e", prio: 6, label: (s) => (worn(s.id) ? "Take off" : "Wear"), canShow: (s) => s.kind === "wear" && owns(s) && !holding(s.S, s.id), onSelect: (s) => { if (worn(s.id)) CBZ.cityUnwear(s.id); else CBZ.cityWear(s.id); } },
        { id: "west-try", slot: "e", prio: 6, label: "Try on", canShow: (s) => s.kind === "wear" && !owns(s) && !holding(s.S, s.id), onSelect: take },
        { id: "west-take", slot: "e", prio: 6, label: "Take", canShow: (s) => s.kind === "tack" && !holding(s.S, s.id), onSelect: take },
        { id: "west-back", slot: "e", prio: 6, label: "Put back", canShow: (s) => shop(s) && !!holding(s.S, s.id), onSelect: back },
        { id: "west-goods", slot: "e", prio: 6, label: "Buy", canShow: (s) => s.kind === "goods", onSelect: goods },
        { id: "west-pay", slot: "e", prio: 8, label: (s) => asIs("Pay " + usd(s.S.till ? s.S.till.total() : 0)), canShow: (s) => s.kind === "till" && !!(s.S.till && s.S.till.held.length), onSelect: (s) => pay(s.S) },
      ].concat(CBZ.clothingMirrorVerbs ? CBZ.clothingMirrorVerbs("west-") : []) });
  }
  Object.assign(O, { fill, empty, take, back, pay, goods, slots: (S) => S.slots, till });
})();
