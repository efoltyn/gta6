/* ============================================================
   city/tackshop.js: CBZ.tackShop, WHAT A HORSE WEARS AND EATS.

   The catalogue of saddles, pads and bridles. The pieces themselves are
   city/tack.js's, the same ones the horse has on.

     CBZ.tackShop.ITEMS[id]          { id, slot, name, price, look, ... }
     CBZ.tackShop.list(slot)         cheapest first
     CBZ.tackShop.buy(id)            pay, and it hangs in your tack room
     CBZ.tackShop.saddleMesh(id)     Group. forward +x, up +y; its origin the
                                     top of the bar it sits on
     CBZ.tackShop.bridleMesh(id)     hanging: its origin the peg, which runs
                                     along x; the brow looks to +x
     CBZ.tackShop.foldMesh(id, w, h, d)   a blanket folded for the shelf
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ) return;

  /* ---- THE CATALOGUE. look: one line on how it looks. ------------------------ */
  const ITEMS = {};
  const it = (id, slot, name, price, look, more) => { ITEMS[id] = Object.assign({ id, slot, name, price, look }, more); };
  it("saddle_cordura", "saddle", "Used Cordura saddle", 180, "Black cloth saddle gone grey, tan suede seat worn shiny, thin horn, plastic stirrups.");
  it("saddle_trail", "saddle", "Trail saddle", 650, "Plain mid-brown leather, round skirts, padded brown suede seat, wooden stirrups.");
  it("saddle_roper", "saddle", "Ranch roper", 1900, "Chestnut leather, basket stamp, rough-out fenders, a thick horn wrapped in white rubber, low cantle.");
  it("saddle_barrel", "saddle", "Tooled barrel saddle", 4800, "Honey leather carved with flowers, turquoise suede seat, high cantle, tall thin horn, silver conchos.");
  it("saddle_parade", "saddle", "Silver parade saddle", 14500, "Black carved leather under silver: horn, cantle and corners plated, conchos the size of a hand, covered stirrups.");
  it("saddle_custom", "saddle", "Made for you", 38000, "One man's winter: oxblood and cream leather, roses cut deep and coloured, gold on the horn, your initials on the cantle.");
  it("saddle_race", "saddle", "Race saddle", 420, "A pound of black calfskin, no horn, irons up short.");
  it("saddle_english", "saddle", "Close-contact saddle", 1250, "Havana brown, no horn, long flaps, steel irons.");

  it("pad_army", "pad", "Army blanket", 25, "Grey wool, a black stripe.", { hex: 0x74756c, stripe: [0x1d1e20], cut: "blanket" });
  it("pad_felt", "pad", "Felt pad", 70, "Thick brown felt, leather at the withers.", { hex: 0x6a5038, stripe: [], cut: "pad" });
  it("pad_red", "pad", "Woven blanket, red", 95, "Dark red with cream and black diamonds.", { hex: 0x7a2a22, stripe: [0xe6d9bd, 0x1c1a1a, 0xc98a3a], cut: "woven" });
  it("pad_blue", "pad", "Woven blanket, blue", 95, "Indigo with sand and white bands.", { hex: 0x27436b, stripe: [0xd9c9a0, 0xf0ece2, 0x8d3a2a], cut: "woven" });
  it("pad_wool", "pad", "Show blanket", 380, "New Zealand wool, turquoise, black and copper.", { hex: 0x15605f, stripe: [0x121416, 0xb9693a, 0xe9e2d2], cut: "woven", fine: 1 });
  it("pad_numnah", "pad", "White saddlecloth", 60, "White quilted cotton.", { hex: 0xeeece4, stripe: [], cut: "square" });

  it("bridle_halter", "bridle", "Rope halter", 18, "Knotted blue rope.");
  it("bridle_work", "bridle", "Work bridle", 65, "Plain harness leather, a snaffle.");
  it("bridle_ranch", "bridle", "Ranch headstall", 240, "Chestnut, basket stamp, split ear, copper on the bit.");
  it("bridle_show", "bridle", "Silver headstall", 1350, "Black, silver on every strap, engraved shanks.");

  const list = (slot) => Object.keys(ITEMS).map((k) => ITEMS[k]).filter((i) => i.slot === slot).sort((a, b) => a.price - b.price);

  // what goes into a horse, sold as goods like any other food (city/economy.js): a hand, a bag, a slab off the bale
  const E = CBZ.cityEcon && CBZ.cityEcon.ITEMS;
  if (E) Object.assign(E, { Hay: { value: 9, tag: "horse" }, Oats: { value: 14, tag: "horse" }, Carrot: { value: 1, tag: "food", heal: 4 }, "Sugar Cube": { value: 1, tag: "horse" }, "Dandy Brush": { value: 16, tag: "horse" } });

  function buy(id) {
    const I = ITEMS[id], S = CBZ.stable; if (!I || !S || !S.pay(I.price)) return false;
    S.stow(id, 1); S.keep(); return true;
  }
  const shop = CBZ.tackShop = { ITEMS, list, buy };
  if (!THREE) return;

  /* ---- THE BLANKET. Woven ones have their bands across, front to back ------------- */
  const BLANK = {};
  function clothMap(I) {
    if (BLANK[I.id]) return BLANK[I.id];
    const W = 256, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"), css = (h) => "#" + ("00000" + h.toString(16)).slice(-6), r = CBZ.stable ? CBZ.stable.dice(I.price) : Math.random;
    x.fillStyle = css(I.hex); x.fillRect(0, 0, W, H); const st = I.stripe;
    if (I.cut === "blanket") for (const y of [.08, .92]) { x.fillStyle = css(st[0]); x.fillRect(0, y * H - 9, W, 18); }
    if (I.cut === "woven") for (const m of [0, 1]) {                        // the bands, the same at either end; diamonds in the widest
      const Y = (t) => (m ? 1 - t : t) * H, band = (a, b, h) => { x.fillStyle = css(h); x.fillRect(0, Math.min(Y(a), Y(b)), W, Math.abs(Y(b) - Y(a))); };
      band(.02, .045, st[1]); band(.055, .075, st[0]); band(.09, .25, st[1]); band(.10, .24, st[2] != null ? st[2] : st[0]); band(.28, .295, st[0]); band(.305, .315, st[1]); band(.40, .43, st[0]);
      const n = I.fine ? 8 : 5; for (let i = 0; i < n; i++) for (const [k, h] of [[1, st[0]], [.62, st[1]], [.30, I.hex]]) { const cx = (i + .5) / n * W, cy = Y(.17), a = W / n / 2 * k, b = .068 * H * k, S = 6; x.fillStyle = css(h); for (let q = -S; q <= S; q++) { const w = a * (1 - Math.abs(q) / (S + 1)); x.fillRect(cx - w, cy + q / S * b - b / S / 2, w * 2, b / S + 1); } }
    }
    if (I.cut === "square") { x.strokeStyle = "rgba(120,120,110,.35)"; x.lineWidth = 1; for (let i = -H; i < H * 2; i += 26) { x.beginPath(); x.moveTo(0, i); x.lineTo(W, i + W); x.moveTo(W, i); x.lineTo(0, i + W); x.stroke(); } }
    // the threads
    for (let y = 0; y < H; y += 3) { x.fillStyle = "rgba(0,0,0," + (.05 + .07 * r()).toFixed(3) + ")"; x.fillRect(0, y, W, 1); } for (let q = 0; q < W; q += 3) { x.fillStyle = "rgba(255,255,255," + (.02 + .05 * r()).toFixed(3) + ")"; x.fillRect(q, 0, 1, H); }
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; const m = new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }); m._shared = true; return (BLANK[I.id] = m);
  }
  // folded twice for the shelf, the folds to the front (+x): w deep, d wide, h high
  const FOLD = {};
  function foldGeo(w, h, d) {
    const key = w + "|" + h + "|" + d; if (FOLD[key]) return FOLD[key];
    const n = 8, P = [], U = [], I = [], t = h / 4 * .94, put = (p, u, v) => { P.push(p[0], p[1], p[2]); U.push(u, v); return P.length / 3 - 1; };
    const quad = (a, b, c, e) => I.push(a, b, c, b, e, c);
    for (const [R, back, v0] of [[h / 2, 0, 0], [h / 4, .012, .5]]) {        // the outer fold, the one inside it
      const line = (r) => { const L = [[back - w / 2, h / 2 - r]]; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; L.push([w / 2 - h / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r]); } L.push([back - w / 2, h / 2 + r]); return L; };
      const out = line(R), inn = line(Math.max(.001, R - t)), v = (i) => v0 + .5 * (i ? i > n + 1 ? 1 : .44 + .12 * (i - 1) / n : 0), at = (p, z) => [p[0], p[1], (z - .5) * d];
      for (const L of [out, inn]) { const a = L.map((p, i) => put(at(p, 0), 0, v(i))), b = L.map((p, i) => put(at(p, 1), 1, v(i))); for (let i = 0; i + 1 < L.length; i++) quad(a[i], b[i], a[i + 1], b[i + 1]); }
      for (const z of [0, 1]) { const a = out.map((p, i) => put(at(p, z), z, v(i))), b = inn.map((p, i) => put(at(p, z), z, v(i))); for (let i = 0; i + 1 < out.length; i++) quad(a[i], b[i], a[i + 1], b[i + 1]); }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); G.setIndex(I); G.computeVertexNormals(); G._shared = true; return (FOLD[key] = G);
  }
  shop.foldMesh = function (id, w, h, d) { const m = new THREE.Mesh(foldGeo(w || .5, h || .085, d || .42), clothMap(ITEMS[id] || ITEMS.pad_red)); m.castShadow = true; return m; };

  shop.saddleMesh = (id) => (CBZ.tack ? CBZ.tack.mesh(ITEMS[id] && ITEMS[id].slot === "saddle" ? id : "saddle_trail") : new THREE.Group());
  // off his head it swings down: the cheeks plumb, the bit lowest
  shop.bridleMesh = function (id) { const g = new THREE.Group(); if (CBZ.tack) { const m = CBZ.tack.mesh(ITEMS[id] && ITEMS[id].slot === "bridle" ? id : "bridle_work"); for (const c of m.children) c.position.x += .13; m.rotation.z = -.42; g.add(m); } return g; };
})();
