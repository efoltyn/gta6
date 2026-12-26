/* ============================================================
   city/tackshop.js: CBZ.tackShop, WHAT A HORSE WEARS AND EATS.

   The catalogue of saddles, pads and bridles and the things themselves as
   real pieces: a saddle built the way one is built (tree, swell, horn, seat,
   cantle, skirts, fenders, stirrups, strings, cinch), stamped leather, silver
   that shines.

     CBZ.tackShop.ITEMS[id]          { id, slot, name, price, look, ... }
     CBZ.tackShop.list(slot)         cheapest first
     CBZ.tackShop.saddleMesh(id, o)  Group. forward +x, up +y; the top of the
                                     back under the seat is its origin.
                                     o.back {a, b}: the barrel's half breadth
                                     and depth (m); o.cinch: the girth is on
     CBZ.tackShop.padMesh(id, o)     the blanket under it, same frame
     CBZ.tackShop.bridleMesh(id)     hanging on a peg: origin the crown
     CBZ.tackShop.buy(id)            pay, and it hangs in your tack room
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ) return;

  /* ---- THE CATALOGUE. look: one line on how it looks. ------------------------ */
  const ITEMS = {};
  const it = (id, slot, name, price, look, more) => { ITEMS[id] = Object.assign({ id, slot, name, price, look }, more); };
  // art: 0 smooth, 1 basket stamp on the skirts, 2 flowers all over. hide: the leather; seat: what one sits on
  it("saddle_cordura", "saddle", "Used Cordura saddle", 180, "Black cloth saddle gone grey, tan suede seat worn shiny, thin horn, plastic stirrups.", { hide: 0x2a2b2d, trim: 0x6a4a30, seat: 0x7a6248, art: 0, horn: 0x1c1c1e, cloth: 1, stirrup: 0x1a1a1c, cantle: .82, swell: .92 });
  it("saddle_trail", "saddle", "Trail saddle", 650, "Plain mid-brown leather, round skirts, padded brown suede seat, wooden stirrups.", { hide: 0x7a4a28, trim: 0x55331c, seat: 0x4c3222, art: 0, horn: 0x6a3f22, stirrup: 0x9a7040, cantle: .95, swell: .95, round: 1 });
  it("saddle_roper", "saddle", "Ranch roper", 1900, "Chestnut leather, basket stamp, rough-out fenders, a thick horn wrapped in white rubber, low cantle.", { hide: 0x8d5226, trim: 0x5f3416, seat: 0x9a6b42, art: 1, horn: 0xe6dfcf, thick: 1.45, rough: 1, stirrup: 0x6b4526, cantle: .74, swell: 1.02, studs: 1 });
  it("saddle_barrel", "saddle", "Tooled barrel saddle", 4800, "Honey leather carved with flowers, turquoise suede seat, high cantle, tall thin horn, silver conchos.", { hide: 0xb0733a, trim: 0x7d4a1f, seat: 0x2d8a8c, art: 2, horn: 0xb0733a, thick: .8, tall: 1.18, stirrup: 0xa9adb2, metalStirrup: 1, cantle: 1.22, swell: 1.12, conchos: 1, round: 1 });
  it("saddle_parade", "saddle", "Silver parade saddle", 14500, "Black carved leather under silver: horn, cantle and corners plated, conchos the size of a hand, covered stirrups.", { hide: 0x2a201a, trim: 0x100c0a, seat: 0x1d1815, art: 2, horn: 0xb6bac1, silverHorn: 1, stirrup: 0x2a201a, taps: 1, cantle: 1.12, swell: 1.05, conchos: 2, plates: 1 });
  it("saddle_custom", "saddle", "Made for you", 38000, "One man's winter: oxblood and cream leather, roses cut deep and coloured, gold on the horn, your initials on the cantle.", { hide: 0x5c1f1b, trim: 0xd8c8a6, seat: 0xd8c8a6, art: 2, horn: 0xc79a3c, silverHorn: 1, gold: 1, stirrup: 0x5c1f1b, taps: 0, cantle: 1.08, swell: 1.05, conchos: 2, plates: 1, made: 1 });
  it("saddle_race", "saddle", "Race saddle", 420, "A pound of black calfskin, no horn, irons up short.", { english: 1, hide: 0x141416, trim: 0x0c0c0d, seat: 0x1b1b1e, len: .34, flap: .20, art: 0 });
  it("saddle_english", "saddle", "Close-contact saddle", 1250, "Havana brown, no horn, long flaps, steel irons.", { english: 1, hide: 0x5a331c, trim: 0x3f2312, seat: 0x643a20, len: .46, flap: .40, art: 0 });

  it("pad_army", "pad", "Army blanket", 25, "Grey wool, a black stripe.", { hex: 0x74756c, stripe: [0x1d1e20], cut: "blanket" });
  it("pad_felt", "pad", "Felt pad", 70, "Thick brown felt, leather at the withers.", { hex: 0x6a5038, stripe: [], cut: "pad" });
  it("pad_red", "pad", "Woven blanket, red", 95, "Dark red with cream and black diamonds.", { hex: 0x7a2a22, stripe: [0xe6d9bd, 0x1c1a1a, 0xc98a3a], cut: "woven" });
  it("pad_blue", "pad", "Woven blanket, blue", 95, "Indigo with sand and white bands.", { hex: 0x27436b, stripe: [0xd9c9a0, 0xf0ece2, 0x8d3a2a], cut: "woven" });
  it("pad_wool", "pad", "Show blanket", 380, "New Zealand wool, turquoise, black and copper.", { hex: 0x15605f, stripe: [0x121416, 0xb9693a, 0xe9e2d2], cut: "woven", fine: 1 });
  it("pad_numnah", "pad", "White saddlecloth", 60, "White quilted cotton.", { hex: 0xeeece4, stripe: [], cut: "square" });

  it("bridle_halter", "bridle", "Rope halter", 18, "Knotted blue rope.", { hide: 0x2f5a8a, rope: 1 });
  it("bridle_work", "bridle", "Work bridle", 65, "Plain harness leather, a snaffle.", { hide: 0x5b3820, metal: 0x9a9da2 });
  it("bridle_ranch", "bridle", "Ranch headstall", 240, "Chestnut, basket stamp, split ear, copper on the bit.", { hide: 0x8d5226, metal: 0xb9bcc0, conchos: 1 });
  it("bridle_show", "bridle", "Silver headstall", 1350, "Black, silver on every strap, engraved shanks.", { hide: 0x17120f, metal: 0xdadde2, conchos: 2 });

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

  /* ---- PIECES ---------------------------------------------------------------- */
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), lerp = (a, b, t) => a + (b - a) * t, sm = (t) => { t = cl(t); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
  const shade = (h, k) => (Math.min(255, Math.round((h >> 16 & 255) * k)) << 16) | (Math.min(255, Math.round((h >> 8 & 255) * k)) << 8) | Math.min(255, Math.round((h & 255) * k));
  // sheets of corners [x, y, z, hex, u, v]; every sheet keeps its own smooth normals
  function Skin() { this.p = []; this.c = []; this.t = []; this.i = []; }
  Skin.prototype.sheet = function (rows, loop, flip) {
    const base = this.p.length / 3, n = rows[0].length, m = loop ? n : n - 1;
    for (const r of rows) for (const q of r) { this.p.push(q[0], q[1], q[2]); this.c.push((q[3] >> 16 & 255) / 255, (q[3] >> 8 & 255) / 255, (q[3] & 255) / 255); this.t.push(q[4] != null ? q[4] : .5, q[5] != null ? q[5] : .5); }
    for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k < m; k++) { const a = base + r * n + k, b = base + r * n + (k + 1) % n, c = a + n, d = b + n; if (flip) this.i.push(a, c, b, b, c, d); else this.i.push(a, b, c, b, d, c); }
  };
  // a cord along pts, r thick (a number, or a function of its share of the way), flat: how much thinner across
  Skin.prototype.cord = function (pts, r, hex, o) {
    o = o || {}; const S = o.sides || 6, n = pts.length, rows = [], T = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), ref = new THREE.Vector3().fromArray(o.up || [0, 1, 0]);
    for (let i = 0; i < n; i++) {
      const a = pts[o.loop ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[o.loop ? (i + 1) % n : Math.min(n - 1, i + 1)];
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); W.crossVectors(T, ref); if (W.lengthSq() < 1e-4) W.crossVectors(T, new THREE.Vector3(1, 0, .01)); W.normalize(); U.crossVectors(W, T);
      const rr = typeof r === "function" ? r(i / (n - 1)) : r, h = typeof hex === "function" ? hex(i / (n - 1)) : hex, row = [];
      for (let k = 0; k < S; k++) { const g = k / S * TAU, c = Math.cos(g) * rr, s = Math.sin(g) * rr * (o.flat || 1); row.push([pts[i][0] + W.x * c + U.x * s, pts[i][1] + W.y * c + U.y * s, pts[i][2] + W.z * c + U.z * s, shade(h, .9 + .1 * Math.sin(g)), .5, .5]); }
      rows.push(row);
    }
    if (o.loop) rows.push(rows[0]); else for (const e of [0, n - 1]) { const c = [pts[e][0], pts[e][1], pts[e][2], rows[e][0][3], .5, .5], cap = rows[e].map(() => c); if (e) rows.push(cap); else rows.unshift(cap); }
    this.sheet(rows, true);
  };
  // a round boss on a surface: at p, facing n, r across, h proud
  Skin.prototype.boss = function (p, n, r, h, hex, petals) {
    const N = new THREE.Vector3().fromArray(n).normalize(), A = new THREE.Vector3(0, 1, 0).cross(N); if (A.lengthSq() < 1e-4) A.set(1, 0, 0); A.normalize(); const B = new THREE.Vector3().crossVectors(N, A), S = petals ? 24 : 12, rows = [];
    for (const [k, d, s] of [[1, 0, .55], [.98, .5, .85], [.72, .95, 1.1], [.45, .7, .8], [.2, 1.1, 1.15], [0, 1.2, 1.2]]) { const row = []; for (let i = 0; i < S; i++) { const g = i / S * TAU, q = r * k * (petals && k > .6 ? 1 + .09 * Math.cos(g * petals) : 1), o = d * h; row.push([p[0] + A.x * Math.cos(g) * q + B.x * Math.sin(g) * q + N.x * o, p[1] + A.y * Math.cos(g) * q + B.y * Math.sin(g) * q + N.y * o, p[2] + A.z * Math.cos(g) * q + B.z * Math.sin(g) * q + N.z * o, shade(hex, s * (petals && k > .6 ? .92 + .12 * Math.cos(g * petals) : 1)), .5, .5]); } rows.push(row); }
    this.sheet(rows, true);
  };
  Skin.prototype.geo = function () {
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); G.setAttribute("uv", new THREE.Float32BufferAttribute(this.t, 2)); G.setIndex(this.i); G.computeVertexNormals(); G.computeBoundingSphere(); G._shared = true; return G;
  };

  /* STAMPED LEATHER. One tile, painted once a pattern, that darkens the hide where the tool went in.
     Its left strip is plain: what has no pattern on it samples there. */
  const TILE = {};
  function leatherMap(art) {
    if (TILE[art]) return TILE[art];
    const N = 512, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"), r = CBZ.stable ? CBZ.stable.dice(art + 5) : Math.random;
    x.fillStyle = "#f4f4f4"; x.fillRect(0, 0, N, N);
    for (let i = 0; i < 2600; i++) { const v = 215 + Math.floor(40 * r()); x.fillStyle = "rgba(" + v + "," + v + "," + v + ",.5)"; x.fillRect(r() * N, r() * N, 1 + 2 * r(), 1 + 2 * r()); }
    const X0 = 64;                                    // (.. the plain strip)
    if (art === 1) {                                  // basket: threes of short bars, over and under
      const q = (N - X0) / 14; for (let j = 0; j < N / q; j++) for (let i = 0; i < 14; i++) { const X = X0 + i * q, Y = j * q, up = (i + j) & 1; for (let k = 0; k < 3; k++) { x.fillStyle = "rgba(60,40,30,.5)"; if (up) x.fillRect(X + q * (.08 + .31 * k), Y + 1, q * .05, q - 2); else x.fillRect(X + 1, Y + q * (.08 + .31 * k), q - 2, q * .05); } x.strokeStyle = "rgba(40,25,18,.62)"; x.lineWidth = 2; x.strokeRect(X, Y, q, q); }
    }
    if (art === 2) {                                  // flowers: a ground beaten dark, roses and leaves left standing
      x.fillStyle = "rgba(70,44,30,.62)"; x.fillRect(X0, 0, N - X0, N); for (let i = 0; i < 5000; i++) { x.fillStyle = r() > .5 ? "rgba(40,24,16,.35)" : "rgba(150,120,100,.25)"; x.beginPath(); x.arc(X0 + r() * (N - X0), r() * N, 1.6, 0, 7); x.fill(); }
      const petal = (cx, cy, a, l, w) => { x.save(); x.translate(cx, cy); x.rotate(a); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * .35, -w, l, 0); x.quadraticCurveTo(l * .35, w, 0, 0); x.fillStyle = "#f2efe9"; x.fill(); x.strokeStyle = "rgba(60,36,22,.75)"; x.lineWidth = 2.4; x.stroke(); x.beginPath(); x.moveTo(l * .1, 0); x.lineTo(l * .8, 0); x.lineWidth = 1.4; x.strokeStyle = "rgba(90,60,40,.6)"; x.stroke(); x.restore(); };
      const rose = (cx, cy, R) => { for (let i = 0; i < 9; i++) petal(cx, cy, i / 9 * 6.283 + .3, R * 1.75, R * .5); for (const [q, n] of [[1, 8], [.7, 6], [.42, 5]]) for (let i = 0; i < n; i++) { const a = i / n * 6.283 + q * 3; x.beginPath(); x.arc(cx + Math.cos(a) * R * q * .55, cy + Math.sin(a) * R * q * .55, R * q * .42, 0, 7); x.fillStyle = q > .5 ? "#f6f3ee" : "#fff"; x.fill(); x.strokeStyle = "rgba(70,42,26,.72)"; x.lineWidth = 2; x.stroke(); } x.beginPath(); x.arc(cx, cy, R * .16, 0, 7); x.fillStyle = "rgba(80,50,32,.8)"; x.fill(); };
      const vine = (a, b, k) => { x.beginPath(); x.moveTo(a[0], a[1]); x.bezierCurveTo(a[0] + k, a[1] + 60, b[0] - k, b[1] - 60, b[0], b[1]); x.strokeStyle = "rgba(60,36,22,.8)"; x.lineWidth = 9; x.stroke(); x.strokeStyle = "#f2efe9"; x.lineWidth = 5; x.stroke(); };
      const R = [[150, 110, 44], [330, 60, 34], [440, 200, 42], [250, 260, 46], [120, 370, 36], [390, 390, 46], [240, 460, 32]];
      for (let i = 0; i + 1 < R.length; i++) vine(R[i], R[i + 1], i & 1 ? 70 : -70);
      for (let i = 0; i < 46; i++) petal(X0 + 20 + r() * (N - X0 - 40), r() * N, r() * 6.283, 26 + 22 * r(), 7 + 5 * r());
      for (const q of R) rose(q[0], q[1], q[2]);
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t._shared = true; return (TILE[art] = t);
  }
  const MAT = {};
  function hideMat(art, cloth) { const k = art + "|" + (cloth ? 1 : 0); return MAT[k] || (MAT[k] = Object.assign(new THREE.MeshPhongMaterial({ vertexColors: true, map: leatherMap(art), side: THREE.DoubleSide, shininess: cloth ? 4 : 26, specular: cloth ? 0x060606 : 0x33261a }), { _shared: true })); }
  function metalMat() { return MAT.metal || (MAT.metal = Object.assign(new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 95, specular: 0xb8b8b0 }), { _shared: true })); }
  // (u, v) of a place on stamped leather, in metres: over the plain strip or on the pattern
  const uvOf = (on, a, b) => (on ? [.14 + .84 * ((a * 2.6) % 1 + 1) % 1 * .999, b * 2.6] : [.06, b * 2.6]);

  /* ---- A STOCK SADDLE ---------------------------------------------------------
     The back it lies on is half an ellipse, a wide and b deep. over(x, f, o): the
     place o above it, f of the way round to the side (radians from the spine). */
  const BACK = { a: .30, b: .37 };
  const over = (B, x, f, o) => [x, (B.b + o) * Math.cos(f) - B.b, (B.a + o) * Math.sin(f)];
  const nrmAt = (B, f) => [0, Math.cos(f) / B.b, Math.sin(f) / B.a];
  // a flap of leather lying on the horse: x0..x1 long, f0..f1 round, corners rounded by `rd`, thick t; its edge bound in `trim`
  function flap(L, B, s, x0, x1, f0, f1, o, t, hex, trim, on, rd, nx, nf) {
    nx = nx || 12; nf = nf || 9; const rows = [], edge = [];
    const cut = (u) => { const e = Math.min(u, 1 - u) * (x1 - x0), r = rd; return e >= r ? 1 : 1 - (1 - Math.sqrt(Math.max(0, 1 - Math.pow((r - e) / r, 2)))) * r / (B.b * (f1 - f0)); };
    for (let j = 0; j <= nf; j++) { const row = []; for (let i = 0; i <= nx; i++) { const u = i / nx, f = lerp(f0, f0 + (f1 - f0) * cut(u), j / nf), x = lerp(x0, x1, u), q = over(B, x, f * s, o + t), k = .92 + .1 * Math.sin(u * 9 + j) * .3 - (j === nf || !i || i === nx ? .1 : 0), uv = uvOf(on, x * (s > 0 ? 1 : 1) + .4, f * B.b); row.push([q[0], q[1], q[2], shade(hex, k), uv[0], uv[1]]); } rows.push(row); }
    L.sheet(rows, false, s < 0);
    for (let j = 0; j <= nf; j++) edge.push(rows[j][0]); for (let i = 1; i <= nx; i++) edge.push(rows[nf][i]); for (let j = nf - 1; j >= 0; j--) edge.push(rows[j][nx]);
    if (trim != null) L.cord(edge.map((q) => [q[0], q[1], q[2]]), .0042, trim, { sides: 5 });
    return edge;
  }
  // where a hanging strap goes: round the barrel to its widest, then straight down
  const hang = (B, x, d, o) => { const f = d / ((B.a + B.b) / 2); if (f < 1.45) return over(B, x, f, o); const q = over(B, x, 1.45, o); return [x, q[1] - (d - 1.45 * (B.a + B.b) / 2), q[2]]; };

  function stock(I, o) {
    const B = Object.assign({}, BACK, o.back), L = new Skin(), S = new Skin(), H = I.hide, T = I.trim, silver = I.gold ? 0xc79a3c : 0xb6bac1, on = I.art > 0;
    const sw = I.swell, ca = I.cantle;
    for (const s of [-1, 1]) {
      // fleece, skirt, and the jockey over it (the leaf at the root of the seat)
      flap(L, B, s, -.345, .285, .05, 1.02, .008, .012, 0xcfc4aa, null, false, .11, 12, 6);
      const ed = flap(L, B, s, -.36, .30, .05, 1.06, .024, .005, H, I.cloth ? T : shade(H, .55), on, I.round ? .20 : .07, 16, 9);
      flap(L, B, s, -.30, -.09, .18, .74, .040, .004, shade(H, 1.04), shade(H, .6), on, .08, 8, 6);
      flap(L, B, s, .06, .235, .30, .78, .040, .004, shade(H, 1.04), shade(H, .6), on, .05, 7, 5);
      // the fender: from under the seat down the ribs, narrow at the foot
      const rows = [], F0 = .22, F1 = .60; for (let j = 0; j <= 12; j++) { const t = j / 12, w = lerp(.185, .078, sm((t - .28) / .7)) / 2 * (t < .16 ? .62 + .38 * t / .16 : 1), row = []; for (let i = 0; i <= 6; i++) { const u = i / 6 * 2 - 1, x = -.005 + u * w + .035 * t, q = hang(B, x, lerp(F0, F1, t), .052 + .006 * (1 - u * u)), uv = uvOf(on && !I.rough, x + .5, t * .4); row.push([q[0], q[1], q[2] * s, shade(I.rough ? shade(H, 1.18) : H, .97 - .12 * Math.pow(Math.abs(u), 6)), uv[0], uv[1]]); } rows.push(row); } L.sheet(rows, false, s > 0);
      const bd = rows.map((r) => r[0]).concat(rows.map((r) => r[6]).reverse()); L.cord(bd.map((q) => [q[0], q[1], q[2]]), .0036, shade(H, .55), { sides: 4, loop: true });
      // the leather it hangs by, and the stirrup: a bow with a tread
      const foot = hang(B, .035, F1, .056), y0 = foot[1], z0 = foot[2] * s, hexS = I.stirrup;
      L.cord([[.035, y0 + .03, z0], [.035, y0 - .075, z0]], .021, shade(H, .8), { sides: 8, flat: .45, up: [0, 0, 1] });
      const bow = (I.metalStirrup ? S : L), bw = []; for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); bw.push([.035 + .068 * Math.sign(c) * Math.pow(Math.abs(c), .72) * (n < 0 ? 1 : .55 + .45 * (1 - n)), y0 - .155 + .075 * Math.sign(n) * Math.pow(Math.abs(n), .8), z0]); }
      bow.cord(bw.slice(0, 16), .0125, hexS, { sides: 6, loop: true, up: [0, 0, 1] });
      bow.cord([[-.017, y0 - .226, z0], [.035, y0 - .230, z0], [.087, y0 - .226, z0]], .027, shade(hexS, .85), { sides: 8, flat: .26 });
      if (I.taps) { const r = []; for (let j = 0; j <= 8; j++) { const t = j / 8, row = []; for (let i = 0; i <= 8; i++) { const a = (i / 8 - .5) * 2.5; row.push([-.01 + Math.cos(a) * lerp(.118, .165 - .05 * t, sm(t * 1.4)), y0 - .075 - .235 * t - .05 * t * Math.cos(a), z0 + Math.sin(a) * .062 * (1 - .35 * t * t), shade(H, .95), .14 + .8 * (i / 8), t * .8]); } r.push(row); } L.sheet(r, false); S.cord(r[r.length - 1].map((q) => [q[0], q[1], q[2]]), .004, silver, { sides: 4 }); }
      // rigging: a plate, a dee, the latigo hanging
      const D = over(B, .175, .84 * s, .045); S.cord(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU; return [D[0] + Math.cos(a) * .026, D[1] - .01 + Math.sin(a) * .030, D[2] + .004 * s]; }), .0045, 0xb9bcc0, { loop: true, sides: 5, up: [0, 0, 1] });
      if (!o.cinch) { const pts = []; for (let i = 0; i <= 6; i++) { const q = hang(B, .176, .33 + .062 * i, .048); pts.push([q[0] + .006 * Math.sin(i), q[1], q[2] * s]); } L.cord(pts, .017, shade(H, .7), { sides: 6, flat: .22, up: [1, 0, 0] }); }
      // strings and conchos
      const spots = [[-.315, .34], [-.29, .70], [.215, .42], [.26, .78]]; for (const [x, f] of spots) { const p = over(B, x, f * s, .047), n = nrmAt(B, f * s); if (I.conchos) S.boss(p, n, I.conchos > 1 ? .032 : .020, .007, silver, 12); else L.boss(p, n, .015, .005, T, 0); if (I.conchos !== 2) for (const e of [-1, 1]) { const q = []; for (let i = 0; i <= 5; i++) { const g = over(B, x + e * (.004 + .004 * i), (f + .055 * i) * s, .050); q.push(g); } L.cord(q, .0032, shade(T, 1.1), { sides: 4 }); } }
      if (I.plates) { for (const [x, d] of [[-.33, -1], [.27, 1]]) { const r = []; for (let j = 0; j <= 4; j++) r.push([0, 1, 2, 3].map((i) => { const q = over(B, x - d * .11 * (1 - j / 4) * (i / 3) + d * .018, (1.0 - .13 * (1 - i / 3) * (1) - .02) * s, .034 + .004); return [q[0], q[1], q[2], shade(silver, .75 + .25 * ((i + j) & 1)), .5, .5]; })); S.sheet(r, false, s < 0); } S.cord(ed.filter((_, i) => i > 3 && i < ed.length - 3).map((q) => [q[0], q[1] + .001, q[2] + .003 * s]), .0052, silver, { sides: 5 }); }
      if (I.studs) for (let i = 0; i < 9; i++) { const p = over(B, -.31 + .072 * i, .98 * s, .032); S.boss(p, nrmAt(B, s), .006, .004, 0xc9b46a, 0); }
    }
    /* The tree: swell, seat, cantle, in one skin from the front to the back. [x, height, half breadth, how square, how hollow] */
    const ST = [[.262, .012, .075, 2.4, 0], [.252, .060, .098, 2.6, 0], [.236, .122 * sw, .118 * sw, 3.0, 0], [.212, .150 * sw, .134 * sw, 3.2, 0], [.180, .150 * sw, .132 * sw, 3.0, 0], [.158, .128 * sw, .120, 2.8, 0], [.140, .094, .112, 2.8, .004], [.105, .068, .122, 3.0, .006], [.045, .056, .142, 3.2, .006], [-.030, .052, .164, 3.2, .010], [-.105, .060, .182, 3.0, .020], [-.170, .084, .194, 2.8, .034 * ca], [-.222, .122 * ca, .200, 2.7, .046 * ca], [-.258, .158 * ca, .200, 2.6, .040 * ca], [-.276, .180 * ca, .197, 2.6, .024 * ca]];
    const cross = (q, m) => { const row = [], [x, h, w, p, dip] = q; for (let i = 0; i <= m; i++) { const u = i / m * 2 - 1, e = Math.abs(u), z = w * u * (1 + .05 * (1 - e)), f = Math.asin(Math.max(-1, Math.min(1, z / (B.a + .04)))), low = (B.b + .038) * Math.cos(f) - B.b, y = Math.max(low, lerp(h - dip * (1 - e * e), low, Math.pow(e, p * 1.7))); row.push([x, y, z]); } return row; };
    const M = 18, seatOn = (x, e) => x < .135 && x > -.262 && e < .80, rows = ST.map((q) => cross(q, M).map((p, i) => { const e = Math.abs(i / M * 2 - 1), st = seatOn(p[0], e), uv = uvOf(on && !st, p[0] + .5, p[2] + .5); return [p[0], p[1], p[2], shade(st ? I.seat : H, st ? 1 - .10 * e : .98 - .16 * Math.pow(e, 6)), uv[0], uv[1]]; }));
    L.sheet(rows, false, true);
    // the cantle: a roll along its top, and its back
    const top = rows[rows.length - 1], roll = top.map((q) => [q[0] - .010, q[1] + .004, q[2]]), back = [top.map((q) => [q[0] - .018, q[1], q[2], shade(H, .9), .3 + q[2], .2]), top.map((q) => { const f = Math.asin(Math.max(-1, Math.min(1, q[2] / (B.a + .04)))); return [q[0] - .040 - .012 * (1 - Math.abs(q[2]) / .2), lerp(q[1], (B.b + .036) * Math.cos(f) - B.b, .55), q[2] * 1.01, shade(H, .86), .3 + q[2], .4]; }), top.map((q) => { const f = Math.asin(Math.max(-1, Math.min(1, q[2] / (B.a + .04)))); return [q[0] - .050, (B.b + .036) * Math.cos(f) - B.b, q[2] * 1.02, shade(H, .74), .3 + q[2], .6]; })];
    (I.plates ? S : L).sheet(I.plates ? back.map((r) => r.map((q, i) => [q[0], q[1], q[2], shade(silver, .82 + .2 * ((i >> 1) & 1)), .5, .5])) : back, false, true);
    (I.plates ? S : L).cord(roll.slice(1, -1), (t) => .0115 * (.7 + .3 * Math.sin(Math.PI * t)), I.plates ? silver : T, { sides: 7 });
    // the seat's own welt
    { const w = []; for (const k of [-1, 1]) { const seg = []; for (let r = 6; r < rows.length - 1; r++) { const q = rows[r][k < 0 ? 2 : M - 2]; seg.push([q[0], q[1] + .003, q[2]]); } w.push(k < 0 ? seg : seg.reverse()); } L.cord(w[0], .0032, shade(T, 1.1), { sides: 4 }); L.cord(w[1], .0032, shade(T, 1.1), { sides: 4 }); }
    // the hole under the swell
    { const r = []; for (const k of [1, .02]) r.push(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return [.2635, .012 + Math.sin(a) * .050 * k, Math.cos(a) * .056 * k, 0x0a0706, .06, .5]; })); L.sheet(r, false); L.cord(r[0].map((q) => [q[0], q[1], q[2]]), .005, shade(H, .6), { sides: 5 }); }
    // the horn: a neck leaning on, a flat cap that looks up a little
    { const k = I.thick || 1, h = (I.tall || 1) * .092, y0 = .142 * sw, hs = I.silverHorn ? S : L; L.cord([[.196, y0 - .01, 0], [.203, y0 + h * .45, 0], [.214, y0 + h * .9, 0]], (t) => (.026 - .008 * Math.sin(Math.PI * Math.min(1, t * 1.05))) * k, I.silverHorn ? H : I.horn, { sides: 12, up: [1, 0, 0] });
      if (I.thick > 1.2) for (let i = 0; i < 6; i++) L.cord(Array.from({ length: 12 }, (_, j) => { const a = j / 12 * TAU, y = y0 + .012 + i * .0125; return [.199 + (y - y0) * .12 + Math.cos(a) * .0305, y + .003 * Math.cos(a), Math.sin(a) * .0305]; }), .0062, shade(I.horn, i & 1 ? .9 : 1), { loop: true, sides: 5 });
      const cx = .216, cy = y0 + h, R = .040 * (.8 + .2 * k), cap = []; for (const [q, d, s] of [[.5, -.012, .6], [.92, -.007, .8], [1, .001, 1], [.92, .008, 1.1], [.6, .012, 1.05], [0, .013, 1]]) cap.push(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU, X = Math.cos(a) * R * q, Z = Math.sin(a) * R * q; return [cx + X * .96, cy + d + X * .30, Z, shade(I.horn, s), .06, .5]; })); hs.sheet(cap, true); }
    if (o.cinch) girth(L, S, B, .176, shade(H, .7));
    return [L, S];
  }
  // under the belly and up the other side, a buckle's breadth off the hair
  function girth(L, S, B, x, hex) {
    const r = [[], [], []], w = .062, low = B.a * 2.1; for (let i = 0; i <= 26; i++) { const a = 1.0 + (TAU - 2) * i / 26, c = Math.cos(a), s = Math.sin(a), R = [(B.a + .035) * s, c > 0 ? (B.b + .03) * c - B.b : low * .56 * c - B.b + .01], k = Math.abs(i - 13) < 8 ? 0xcfc4aa : hex, ww = Math.abs(i - 13) < 8 ? w : .024; r[0].push([x - ww, R[1], R[0], shade(k, .8), .06, .5]); r[1].push([x, R[1] - (c < 0 ? .006 : 0), R[0] * 1.01, k, .06, .5]); r[2].push([x + ww, R[1], R[0], shade(k, .8), .06, .5]); }
    L.sheet(r, false); void S;
  }

  /* ---- AN ENGLISH ONE, and a jockey's: a seat, two flaps, two irons --------------- */
  function english(I, o) {
    const B = Object.assign({}, BACK, o.back), L = new Skin(), S = new Skin(), H = I.hide, ln = I.len / 2, rows = [], M = 12;
    for (const [x, h, w] of [[1, .026, .035], [.92, .062, .062], [.72, .064, .080], [.35, .036, .104], [-.10, .030, .142], [-.52, .050, .166], [-.82, .082, .150], [-.97, .086, .112], [-1.03, .052, .080]]) { const r = []; for (let i = 0; i <= M; i++) { const u = i / M * 2 - 1, e = Math.abs(u), z = w * u, f = Math.asin(z / (B.a + .03)), low = (B.b + .018) * Math.cos(f) - B.b, t = i / M; void t; r.push([x * ln, Math.max(low, lerp(h, low, Math.pow(e, 3.4))), z, shade(I.seat, 1 - .15 * e), .06, .5]); } rows.push(r); }
    L.sheet(rows, false, true);
    for (const s of [-1, 1]) {
      const F = [], d1 = I.flap + .10; for (let j = 0; j <= 9; j++) { const t = j / 9, row = []; for (let i = 0; i <= 8; i++) { const u = i / 8 * 2 - 1, w = ln * lerp(.62, .55, t) * (t > .75 ? Math.sqrt(Math.max(.02, 1 - Math.pow((t - .75) / .27, 2))) : 1), q = hang(B, ln * lerp(.10, .34, sm(t)) + u * w, lerp(.10, d1, t), .018 + .008 * (1 - u * u)); row.push([q[0], q[1], q[2] * s, shade(H, 1 - .12 * Math.pow(Math.abs(u), 5)), .06, t]); } F.push(row); } L.sheet(F, false, s > 0);
      L.cord(F.map((r) => r[0]).concat(F[9].slice(1), F.map((r) => r[8]).reverse()).map((q) => [q[0], q[1], q[2]]), .003, shade(H, .6), { sides: 4 });
      const y0 = I.flap > .3 ? .52 : .30, P = [], x = ln * .42; for (let i = 0; i <= 7; i++) { const q = hang(B, x, lerp(.12, y0, i / 7), .034); P.push([q[0], q[1], q[2] * s]); } L.cord(P, .013, shade(H, .8), { sides: 6, flat: .25, up: [1, 0, 0] });
      const e = P[7], iron = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, c = Math.cos(a), n = Math.sin(a); iron.push([e[0] + c * .054 * (n > 0 ? 1 - .45 * n : 1), e[1] - .058 + n * .056 * (n < 0 ? .95 : 1), e[2]]); } S.cord(iron, .0052, 0xc9ccd2, { loop: true, sides: 6, up: [0, 0, 1] });
    }
    if (o.cinch) girth(L, S, B, ln * .5, 0x2a1c14);
    return [L, S];
  }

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
  function padGeo(I, o) {
    const B = Object.assign({}, BACK, o.back), sq = I.cut === "square", x0 = sq ? -.34 : -.43, x1 = sq ? .30 : .37, F = sq ? 1.18 : 1.22, th = I.cut === "pad" ? .022 : .010, K = new Skin(), N = 22, M = 14, rows = [], under = [];
    for (let i = 0; i <= M; i++) { const a = [], b = [], u = i / M, x = lerp(x0, x1, u); for (let k = 0; k <= N; k++) { const v = k / N, f = (v * 2 - 1) * F, w = .004 * Math.sin(u * 7 + v * 13) * Math.abs(v * 2 - 1), q = over(B, x, f, th + .002 + w + (o.lift || 0)), p = over(B, x, f, .002 + w + (o.lift || 0)); a.push([q[0], q[1] + .02 * Math.pow(Math.max(0, u - .7) / .3, 2) * (1 - Math.abs(v * 2 - 1)), q[2], 0xffffff, u, v]); b.push([p[0], p[1], p[2], 0xd0d0d0, u, v]); } rows.push(a); under.push(b); }
    K.sheet(rows, false, false); K.sheet(under, false, true);
    for (const L of [rows[0].map((q, k) => [under[0][k], q]), rows[M].map((q, k) => [under[M][k], q]), rows.map((r, i) => [under[i][0], r[0]]), rows.map((r, i) => [under[i][N], r[N]])]) K.sheet([L.map((q) => q[0]), L.map((q) => q[1])], false);
    return K.geo();
  }

  // ---- hanging on a peg: the headstall, the bit, the reins looped up
  function bridle(I) {
    const L = new Skin(), S = new Skin(), H = I.hide, m = I.metal || 0x9a9da2, w = I.rope ? .007 : .0095, fl = I.rope ? 1 : .32, strap = (P, k) => L.cord(P, w * (k || 1), H, { sides: 6, flat: fl, up: [0, 0, 1] });
    const crown = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10); crown.push([Math.cos(a) * .085, Math.sin(a) * .045 - .05, .012]); } strap(crown);
    for (const s of [-1, 1]) { strap([[s * .085, -.05, .012], [s * .092, -.22, .016], [s * .080, -.40, .018]]); if (I.metal) { S.cord([[s * .080, -.40, .018], [s * .084, -.455, .020], [s * .076, -.52, .036], [s * .078, -.555, .030]], .0055, m, { sides: 6 }); S.boss([s * .083, -.44, .030], [0, 0, 1], .018, .006, I.conchos === 2 ? 0xdadde2 : m, 10); } if (I.conchos) for (const y of I.conchos === 2 ? [-.10, -.17, -.24, -.31] : [-.14]) S.boss([s * .090, y, .021], [0, 0, 1], .013, .005, m, 8); }
    strap([[-.088, -.12, .018], [0, -.105, .030], [.088, -.12, .018]]); if (I.rope || !I.conchos) strap([[-.084, -.36, .018], [-.04, -.35, .034], [.04, -.35, .034], [.084, -.36, .018]]);
    if (I.metal) S.cord([[-.078, -.415, .022], [-.03, -.42, .030], [0, -.405, .032], [.03, -.42, .030], [.078, -.415, .022]], .006, m, { sides: 6 });
    // the reins (a lead, on a halter): up over the peg and down again
    for (const s of I.rope ? [1] : [-1, 1]) { const P = []; for (let i = 0; i <= 16; i++) { const t = i / 16; P.push([s * (.078 - .05 * t + .05 * Math.sin(t * 5)), t < .5 ? lerp(I.rope ? -.40 : -.55, -.88, sm(t * 2)) : lerp(-.88, -.02, sm(t * 2 - 1)), .030 + .012 * s + .02 * Math.sin(t * 6)]); } L.cord(P, w * .8, shade(H, .9), { sides: 5, flat: fl, up: [0, 0, 1] }); }
    return [L, S];
  }

  // ---- built once a kind, the shapes shared by everybody who asks
  const GEO = {};
  function piece(key, make, mats) {
    const Q = GEO[key] || (GEO[key] = make().map((s) => (s.i ? (s.i.length ? s.geo() : null) : s))), grp = new THREE.Group();
    Q.forEach((geo, i) => { if (!geo) return; const m = new THREE.Mesh(geo, mats[i]); m.castShadow = true; m.receiveShadow = true; grp.add(m); });
    return grp;
  }
  const bk = (o) => (o && o.back ? "|" + o.back.a.toFixed(3) + "," + o.back.b.toFixed(3) : "") + (o && o.cinch ? "|c" : "") + (o && o.lift ? "|" + o.lift : "");
  shop.saddleMesh = function (id, o) { const I = ITEMS[id] && ITEMS[id].slot === "saddle" ? ITEMS[id] : ITEMS.saddle_trail; o = o || {}; const g = piece("s:" + I.id + bk(o), () => (I.english ? english : stock)(I, o), [hideMat(I.art, I.cloth), metalMat()]); g.name = "saddle:" + I.id; return g; };
  shop.padMesh = function (id, o) { const I = ITEMS[id] && ITEMS[id].slot === "pad" ? ITEMS[id] : ITEMS.pad_red; o = o || {}; const g = piece("p:" + I.id.replace(/_(red|blue|wool)$/, "") + (I.cut === "woven" ? "" : I.id) + bk(o), () => [padGeo(I, o)], [clothMap(I)]); g.name = "pad:" + I.id; return g; };
  shop.bridleMesh = function (id) { const I = ITEMS[id] && ITEMS[id].slot === "bridle" ? ITEMS[id] : ITEMS.bridle_work; const g = piece("b:" + I.id, () => bridle(I), [hideMat(0, I.rope), metalMat()]); g.name = "bridle:" + I.id; return g; };
  // the blanket folded, for the shelf: w deep d high h
  shop.foldMesh = function (id, w, h, d) { const I = ITEMS[id] || ITEMS.pad_red, m = clothMap(I), grp = new THREE.Group(); w = w || .5; h = h || .085; d = d || .42; const K = new Skin(), n = 10, rows = []; for (const z of [0, 1]) { const r = []; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n, x = i ? Math.cos(a) * h / 2 : 0; r.push([w / 2 - h / 2 + x, h / 2 + Math.sin(a) * h / 2, (z - .5) * d, 0xffffff, z, .1 + .1 * i / n]); } r.unshift([-w / 2, 0, (z - .5) * d, 0xffffff, z, 0]); r.push([-w / 2, h, (z - .5) * d, 0xffffff, z, .45]); rows.push(r); } K.sheet(rows, false); for (const z of [0, 1]) { const c = [0, h / 2, (z - .5) * d, 0xb0b0b0, z, .3]; K.sheet([rows[z], rows[z].map(() => c)], false); } const q = new THREE.Mesh(GEO["f:" + w + h + d] || (GEO["f:" + w + h + d] = K.geo()), m); q.castShadow = true; grp.add(q); return grp; };
  Object.assign(shop, { Skin, shade, metalMat, hideMat });
})();
