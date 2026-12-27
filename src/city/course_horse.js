/* ============================================================
   city/course_horse.js   CBZ.courses.horse: THE RACECOURSE.

   A six furlong dirt oval, run left handed: 1207 m at the inside rail, straights
   of 340 m, 22 m wide, and a chute that carries the backstretch back for the four
   and a half and the five furlongs. Before it a stand of two tiers under one long
   slate roof with a clock gable and two spires, the betting hall under the seats,
   the paddock and its ring behind, the winner's circle past the post, a row of
   barns, a car park and a gate on the road.

   The frame (city/course_kit.js): the post at x 0, +x the way the home straight is
   run, +z toward the stand, the inside rail of the home straight on z 0.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.courseKit;
  if (!K || !K.open) return;
  const { LIT, CUT, hash, clamp, mix, PHONE, lerpHex } = K, PI = Math.PI;
  const NAME = CBZ.FRONTIER ? "Westhaven Downs" : "Mercy Downs", YEAR = CBZ.FRONTIER ? "1911" : "1887";
  const R = 84, L = 339.6, XB = 70, W = 22, G = K.GROUND, CHUTE = 172, LANE = 1.45, STALLS = 10;
  const FUR = 201.168;

  // the house's colours
  const WHITE = 0xf1ece0, CREAM = 0xe2d8c0, GREEN = 0x24452f, DKGREEN = 0x1a3324, BRICK = 0x7b4e40, SLATE = 0x47525c, IRON = 0x2a2f2c, BRASS = 0xb8913f, STONE = 0xb9b2a3, WALNUT = 0x5a3822, OAK = 0x9a6b3f, SOIL = 0x5a4029, HEDGE = 0x33531f, RUBBER = 0x7c4336;

  // ---- the stand's measures
  const SX0 = -120, SX1 = 48, BAY = 8, NB = 21, MID = -36;
  const LOW = { rows: 18, z: 40, y: 1.2, dep: 0.9, rise: 0.34 }, UP = { rows: 14, z: 51, y: 11.42, dep: 0.9, rise: 0.42 };
  const DECK = 7.32, UPF = 11, HALL = { x0: -60, x1: 12, z0: 51.2, z1: 75, y: 0.12, h: 4.5 };
  const TUN = [[-46, -42], [-6, -2]], EAVE = { zf: 44.4, yf: 19.7, zr: 60, yr: 28.4, zb: 77, yb: 19.2 }, HIP = 13;
  const PATH = [55.5, 61.5];                                          // where the horses walk out, beside the stand
  const RECT = [-392, 258, -202, 190];

  /* NIGHT. Sixteen masts round the inside of the course, each with its pool on the dirt; the lamps along the eave for the home
     straight and the apron; lanterns round the paddock. Everything else is dim. */
  const MASTS = [105, 160, 236, 300, 370, 440, 530, 610, 690, 760, 850, 920, 1000].map(s => [s, -9]), BACK = [165, 205, 245], TOP = 21, POOLS = [];
  const LAMPS = [0, 1, 2, 3, 4, 5].map(i => { const a = (i + 0.5) / 6 * 2 * PI; return [-30 + Math.cos(a) * 25.6, 100 + Math.sin(a) * 12]; });
  const fall = (d2, r) => Math.exp(-d2 / (r * r)), past = (v, a, b) => Math.max(0, a - v, v - b);
  function field(x, z) {
    let v = 0.06 + 0.9 * fall(past(x, -128, 56) ** 2, 34) * fall(past(z, -14, 44) ** 2, 13); for (const p of POOLS) { const d = (x - p[0]) ** 2 + (z - p[1]) ** 2; if (d < 26000) v += 0.72 * fall(d, 38) + 0.12 * fall(d, 80); }
    if (z > 70 && z < 130) { v += 0.34 * fall(past(x, -112, 40) ** 2, 9) * fall((z - 78) ** 2, 6); for (const p of LAMPS) v += 0.42 * fall((x - p[0]) ** 2 + (z - p[1]) ** 2, 9); }
    return v;
  }
  const dim = b => { for (const k of ["p", "c", "s"]) b[k].glow(field); };
  // one mast: a tapered pole, a rung ladder, a frame of six lamps turned to the dirt
  function mast(C, P, x, z, ax, az) {
    const S = C.site, h = Math.atan2(ax - x, az - z); P.rod(x, 0, z, x, TOP, z, 0.24, 0x8b9294, 10, 0.12); P.box(x, 0.3, z, 0.9, 0.6, 0.9, STONE); S.solid(x - 0.45, x + 0.45, z - 0.45, z + 0.45, 0, TOP);
    P.at(x, TOP - 0.5, z, h, B => { B.box(0, 0, 0.16, 3.4, 0.12, 0.12, IRON); B.box(0, 0.95, 0.16, 3.4, 0.12, 0.12, IRON); for (let i = 0; i < 6; i++) { const u = -1.1 + (i % 3) * 1.1, y = i < 3 ? 0 : 0.95; B.box(u, y, 0.4, 0.74, 0.6, 0.3, 0x3a4044, 0, 0.55); B.in(LIT.lamp, Q => Q.box(u, y - 0.09, 0.56, 0.6, 0.46, 0.02, 0xfff6e2, 0, 0.55)); } });
    C.lamps.push({ x, z, y: TOP, far: true });
  }

  let T = {};                                                         // the signs' places on their sheet
  function plan(C) {
    const S = C.signs, k = C.SK, t = (w, h, s, o) => S.text(Math.round(w * k), Math.round(h * k), s, o);
    T.name = t(1100, 128, NAME.toUpperCase(), { bg: null, fg: "#f6efd8", size: 0.9 });
    T.gate = t(900, 190, NAME + "\nRacing since " + YEAR, { bg: "#1d3f2b", fg: "#f0e2b4", rim: "#c9a24c" });
    T.year = t(300, 60, "EST " + YEAR, { bg: null, fg: "#2a3a30", size: 0.8 });
    T.clock = S.add(Math.round(240 * k), Math.round(240 * k), (x, w) => {
      const c = w / 2; x.fillStyle = "#f7f1df"; x.beginPath(); x.arc(c, c, c * 0.97, 0, 7); x.fill(); x.lineWidth = c * 0.07; x.strokeStyle = "#23382c"; x.stroke(); x.fillStyle = "#23382c"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `bold ${c * 0.2}px Georgia, serif`;
      ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((s, i) => { x.save(); x.translate(c + Math.sin(i * PI / 6) * c * 0.75, c - Math.cos(i * PI / 6) * c * 0.75); x.rotate(i * PI / 6); x.fillText(s, 0, 0); x.restore(); });
      for (const [a, l, w2] of [[PI * 0.62, 0.45, 0.07], [PI * 1.12, 0.66, 0.045]]) { x.strokeStyle = "#1b1b1b"; x.lineWidth = c * w2; x.lineCap = "round"; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.sin(a) * c * l, c - Math.cos(a) * c * l); x.stroke(); }
    });
    T.finish = t(360, 64, "FINISH", { bg: "#b3242a", fg: "#fff" });
    T.bet = t(420, 62, "BETTING HALL", { bg: "#1d3f2b", fg: "#f0e2b4", rim: "#c9a24c" });
    T.pad = t(420, 62, "PADDOCK", { bg: "#1d3f2b", fg: "#f0e2b4", rim: "#c9a24c" });
    T.win = t(760, 170, NAME.toUpperCase() + "\nWINNER'S CIRCLE", { bg: "#1d3f2b", fg: "#f0e2b4", rim: "#c9a24c", size: 0.7 });
    T.bar = t(300, 62, "THE PADDOCK BAR", { bg: "#3a2216", fg: "#eccf8a" });
    T.cash = t(420, 56, "CASH AND SELL", { bg: "#17301f", fg: "#f0e2b4" }); T.show = t(420, 56, "WIN   PLACE   SHOW", { bg: "#17301f", fg: "#f0e2b4" });
    T.sec = t(420, 56, "RACE SECRETARY", { bg: "#7c1f22", fg: "#fff3d8" }); T.beer = t(260, 40, "COLD BEER", { bg: "#1d3f2b", fg: "#f0e2b4" }); T.prog = t(300, 62, "PROGRAMMES", { bg: "#7c1f22", fg: "#fff3d8" }); T.closed = t(180, 60, "CLOSED", { bg: "#e9e2d0", fg: "#7c1f22" });
    T.barn = [1, 2, 3].map(n => t(180, 60, "BARN " + n, { bg: "#f1ece0", fg: "#24452f" }));
    T.jock = t(330, 56, "JOCKEYS' ROOM", { bg: "#17301f", fg: "#f0e2b4" }); T.stew = t(330, 56, "STEWARDS", { bg: "#17301f", fg: "#f0e2b4" });
    T.num = []; for (let i = 1; i <= 16; i++) T.num.push(t(64, 64, i, { bg: "#f1ece0", fg: "#1a3324", size: 0.8 }));
    T.stall = ["#c22b2f", "#f4f1e6", "#1f4fa0", "#f2c81e", "#1f7a3d", "#1a1a1a", "#ee7a1d", "#f29ab4", "#2aa9b5", "#7a3d96"].map((c, i) => t(64, 64, i + 1, { bg: c, fg: i === 1 || i === 3 || i === 7 ? "#1a1a1a" : "#fff", size: 0.86, font: "Arial, sans-serif" }));
    T.furl = ["1/8", "1/4", "3/8", "1/2", "5/8"].map(s => t(110, 64, s, { bg: "#f7f3e6", fg: "#1a1a1a", font: "Arial, sans-serif" }));
    // the programme: a page of today's card
    T.page = S.add(Math.round(200 * k), Math.round(260 * k), (x, w, h) => {
      x.fillStyle = "#efe6cf"; x.fillRect(0, 0, w, h); x.fillStyle = "#7c1f22"; x.fillRect(0, 0, w, h * 0.15); x.fillStyle = "#fff3d8"; x.textAlign = "center"; x.font = `bold ${h * 0.075}px Georgia, serif`; x.fillText(NAME, w / 2, h * 0.1);
      for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? "rgba(0,0,0,.05)" : "rgba(0,0,0,0)"; x.fillRect(0, h * (0.2 + i * 0.064), w, h * 0.064); x.fillStyle = "#222"; x.fillRect(w * 0.06, h * (0.215 + i * 0.064), w * 0.06, h * 0.03); x.fillRect(w * 0.18, h * (0.215 + i * 0.064), w * (0.3 + hash(i, 1) * 0.25), h * 0.014); x.fillStyle = "#777"; x.fillRect(w * 0.18, h * (0.236 + i * 0.064), w * (0.2 + hash(i, 2) * 0.3), h * 0.01); x.fillStyle = "#222"; x.fillRect(w * 0.82, h * (0.218 + i * 0.064), w * 0.11, h * 0.02); }
    });
    T.photo = OLD.map((q, i) => S.add(Math.round(236 * k), Math.round(170 * k), (x, w, h) => { x.save(); x.scale(w / 236, h / 170); photo(x, q, i); x.restore(); }));
    T.ads = [["CALLOWAY FEEDS", "#24452f", "#f0e2b4"], ["Lark & Sons Saddlers", "#7c1f22", "#fff3d8"], ["MERIDIAN BANK", "#1c3357", "#fff"], ["Old Copper Rye", "#c9a24c", "#2a1a0c"]].map(([s, bg, fg]) => t(480, 64, s, { bg, fg }));
  }

  /* Old photographs for the hall: the winner stood side on for the camera, his jockey up. The outline of a horse, nose to the
     right, in parts of the picture's width. */
  const OLD = [["Tobacco Road", 1911, "#5d3a22"], ["Lady Calloway", 1926, "#9a6a3c"], ["Sixpence", 1938, "#3a2b22"], ["General Hush", 1949, "#7a4526"], ["Paper Moon", 1963, "#b9b0a2"], ["Dixie Clipper", 1977, "#4a2f20"]];
  const HORSE = [[.84, .085], [.862, .1], [.872, .05], [.892, .115], [.93, .19], [.972, .275], [.962, .318], [.93, .312], [.885, .25], [.845, .245], [.805, .36], [.79, .45], [.795, .51], [.752, .59], [.752, .7], [.75, .75], [.738, .86], [.765, .945], [.715, .945], [.712, .88], [.71, .75], [.695, .63], [.6, .64], [.47, .625], [.385, .588], [.335, .61], [.278, .715], [.268, .86], [.29, .945], [.238, .945], [.232, .87], [.23, .74], [.205, .7], [.212, .62], [.172, .5], [.185, .4], [.24, .345], [.35, .352], [.48, .366], [.6, .325], [.7, .22], [.78, .12]];
  function photo(x, [name, year, coat], i) {
    const X = v => 34 + v * 168, Y = v => 32 + v * 104, path = (L, dx) => { x.beginPath(); const n = L.length, mid = k => [(L[k % n][0] + L[(k + 1) % n][0]) / 2 + dx, (L[k % n][1] + L[(k + 1) % n][1]) / 2]; let m = mid(n - 1); x.moveTo(X(m[0]), Y(m[1])); for (let k = 0; k < n; k++) { m = mid(k); x.quadraticCurveTo(X(L[k][0] + dx), Y(L[k][1]), X(m[0]), Y(m[1])); } x.closePath(); };
    x.fillStyle = "#efe6d0"; x.fillRect(0, 0, 236, 170); x.save(); x.beginPath(); x.rect(8, 8, 220, 134); x.clip(); const g = x.createLinearGradient(0, 8, 0, 142); g.addColorStop(0, "#d8c9a6"); g.addColorStop(0.62, "#b9a57e"); g.addColorStop(0.64, "#8d7a58"); g.addColorStop(1, "#7a6747"); x.fillStyle = g; x.fillRect(8, 8, 220, 134);
    x.fillStyle = "rgba(94,80,56,.55)"; for (let k = 0; k < 7; k++) { x.beginPath(); x.ellipse(10 + k * 38 + hash(i, k) * 14, 92, 24, 14 + hash(k, i) * 16, 0, 0, 7); x.fill(); } x.strokeStyle = "#ece2c8"; x.lineWidth = 2.4; x.beginPath(); x.moveTo(8, 86); x.lineTo(228, 84); x.stroke(); x.lineWidth = 1.6; for (let k = 0; k < 7; k++) { x.beginPath(); x.moveTo(16 + k * 36, 86); x.lineTo(16 + k * 36, 102); x.stroke(); }
    x.fillStyle = "rgba(40,30,18,.4)"; x.beginPath(); x.ellipse(X(0.5), Y(0.95), 66, 5, 0, 0, 7); x.fill(); x.fillStyle = "#33261a"; for (const [a, b] of [[14, 22], [24, 35]]) { x.save(); x.beginPath(); HORSE.slice(a, b).forEach((q, k) => x[k ? "lineTo" : "moveTo"](X(q[0] + (a > 20 ? 0.05 : -0.055)), Y(Math.min(0.93, q[1])))); x.fill(); x.restore(); }
    x.strokeStyle = "#2a1d14"; x.lineCap = "round"; x.lineWidth = 7; x.beginPath(); x.moveTo(X(0.183), Y(0.42)); x.quadraticCurveTo(X(0.12), Y(0.5), X(0.145), Y(0.76)); x.stroke(); path(HORSE, 0); const c = x.createLinearGradient(0, Y(0.3), 0, Y(0.66)); c.addColorStop(0, coat); c.addColorStop(1, "#2e2118"); x.fillStyle = c; x.fill();
    x.lineWidth = 4; x.beginPath(); x.moveTo(X(0.845), Y(0.09)); x.quadraticCurveTo(X(0.75), Y(0.13), X(0.63), Y(0.31)); x.stroke(); x.strokeStyle = "#1c1410"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(X(0.945), Y(0.27)); x.lineTo(X(0.7), Y(0.27)); x.lineTo(X(0.6), Y(0.25)); x.stroke();
    // the jockey: breeches, silks, cap
    x.fillStyle = "#ece4d2"; x.beginPath(); x.moveTo(X(0.47), Y(0.3)); x.lineTo(X(0.6), Y(0.36)); x.lineTo(X(0.565), Y(0.47)); x.lineTo(X(0.52), Y(0.47)); x.lineTo(X(0.53), Y(0.4)); x.lineTo(X(0.455), Y(0.37)); x.fill(); x.fillStyle = "#1c1410"; x.fillRect(X(0.518), Y(0.45), 9, 17); x.fillStyle = ["#7c2f2a", "#33506a", "#3f5b3c", "#b08a3a", "#5a3a5e", "#7c2f2a"][i]; x.beginPath(); x.ellipse(X(0.5), Y(0.17), 11, 19, 0.16, 0, 7); x.fill(); x.lineWidth = 6; x.strokeStyle = x.fillStyle; x.beginPath(); x.moveTo(X(0.52), Y(0.1)); x.lineTo(X(0.6), Y(0.25)); x.stroke(); x.fillStyle = "#c79c78"; x.beginPath(); x.arc(X(0.53), Y(-0.045), 6.4, 0, 7); x.fill(); x.fillStyle = "#e9dfc6"; x.beginPath(); x.arc(X(0.528), Y(-0.062), 7, PI, 0); x.fill(); x.fillRect(X(0.528), Y(-0.066), 11, 2);
    x.fillStyle = "rgba(120,86,40,.2)"; x.fillRect(8, 8, 220, 134); x.restore(); x.fillStyle = "#3a2a1a"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "italic 15px Georgia, serif"; x.fillText(name + ", " + year, 118, 156);
  }

  // ================================================================== the ground and the running rails
  function* ground(C, F) {
    const O = C.oval, b = C.bags(), q = {}, H = LIT.flood, ds = 8;
    POOLS.length = 0; for (const [s] of MASTS) { O.local(s, W * 0.5, q); POOLS.push([q.x, q.z]); } for (const x of BACK) POOLS.push([x, -2 * R - W / 2]);
    // ---- the dirt: darker by the rail where the water truck went last, scuffed pale in the middle
    const NS = Math.ceil(O.lap / ds), ND = 6, shade = (d, s) => { const v = d < 1.5 ? 0.86 : d > 19 ? 0.92 : 1 + 0.05 * Math.sin(s * 0.013) + 0.03 * Math.sin(d * 0.9 + s * 0.031); const k = Math.round(clamp(236 * v, 0, 255)); return k << 16 | k << 8 | k; };
    b.dirt.in(H, B => B.sheet(NS, ND, (i, j, o) => { const s = i / NS * O.lap, d = (1 - j / ND) * W; O.local(i === NS ? 0 : s, d, q); o.x = q.x; o.y = q.y; o.z = q.z; o.u = s / 8; o.v = d / 4; o.hex = shade(d, s); }));
    // the chute, from the outside of the bend back to its end
    const zc = -R, edge = z => XB + Math.sqrt(Math.max(0, (R + W) * (R + W) - (z - zc) * (z - zc)));
    b.dirt.sheet(12, 6, (i, j, o) => { const d = (1 - j / 6) * W, z = -2 * R - d, x0 = edge(z), x1 = XB + CHUTE, x = mix(x1, x0, i / 12); o.x = x; o.y = G; o.z = z; o.u = (XB + CHUTE - x) / 8; o.v = d / 4; o.hex = shade(d, x); });
    yield;
    // ---- the infield, and the grass bank down from the high side of the bends
    b.turf.in(H, B => {
      const n = 160, ring = []; for (let i = 0; i < n; i++) { O.local(i / n * O.lap, 0, q); ring.push([q.x, q.z]); }
      B.land(ring, [], O.y, 0xffffff);
      const cut = O.s2 - 0.658 * R - 0.1;
      B.sheet(NS, 1, (i, j, o) => { const s = i / NS * O.lap, k = O.slope(s), d = W + (j ? 0 : 5 * clamp(k / 0.01, 0, 1)); O.local(i === NS ? 0 : s, d, q); o.x = q.x; o.z = q.z; o.y = G + (j ? k * W : 0); o.u = q.x / 4; o.v = -q.z / 4; o.hex = 0xf0eee6; if (s > cut && s < O.s2) { const e = clamp(1, 0, 1); O.local(s, W, q); o.x = q.x; o.z = q.z; o.y = G + O.slope(s) * W * e; } });
      // everything outside
      const out = []; for (let i = 0; i <= 150; i++) { const s = i / 150 * cut; O.local(s, W + 5 * clamp(O.slope(s) / 0.01, 0, 1), q); out.push([q.x, q.z]); }
      out.push([XB + CHUTE, -2 * R], [XB + CHUTE, -2 * R - W]); for (let i = 0; i <= 190; i++) { const s = mix(O.s2, O.lap, i / 190); O.local(s, W + 5 * clamp(O.slope(s) / 0.01, 0, 1), q); out.push([q.x, q.z]); }
      const [x0, x1, z0, z1] = RECT; B.land([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], [out], G, 0xeeece4);
    });
    yield;
    b.dirt.glow(field); C.lay(F, b, "ground"); yield;
  }
  /* THE RAIL. A white tube on posts that stand back from it and lean over to carry it, so that a horse on the rail has nothing
     to hit. in: the posts are on the infield's side. */
  function rail(C, b, s0, s1, d, back, o) {
    const O = C.oval, step = (o && o.step) || (PHONE ? 5 : 2.6), n = Math.max(1, Math.ceil((s1 - s0) / step)), p = {}, q = {}, r = {}, wood = WHITE;
    let was = null;
    for (let i = 0; i <= n; i++) {
      const s = mix(s0, s1, i / n); O.local(s, d, p); O.local(s, d + back, q); O.local(s, d + back * 0.4, r); const y = p.y;
      b.rod(q.x, y - 0.1, q.z, q.x, y + 0.78, q.z, 0.032, wood, 5, 0.03, false); b.rod(q.x, y + 0.76, q.z, r.x, y + 1.02, r.z, 0.03, wood, 5, 0.03, false); b.rod(r.x, y + 1.02, r.z, p.x, y + 1.07, p.z, 0.03, wood, 5, 0.03, false);
      if (was) { b.rod(was.x, was.y + 1.08, was.z, p.x, y + 1.08, p.z, 0.062, 0xfbf8ef, 7, 0.062, false); b.rod(was.qx, was.y + 0.55, was.qz, q.x, y + 0.55, q.z, 0.025, 0xfbf8ef, 4, 0.025, false); }
      was = { x: p.x, y, z: p.z, qx: q.x, qz: q.z };
    }
    // solid, in pieces that follow the bend
    const L2 = Math.max(1, Math.ceil((s1 - s0) / 9)); let a = null; for (let i = 0; i <= L2; i++) { const s = mix(s0, s1, i / L2); O.local(s, d + back * 0.5, p); if (a) C.site.fence(a.x, a.z, p.x, p.z, 0.3, p.y - 0.2, p.y + 1.12); a = { x: p.x, z: p.z }; }
  }
  function* rails(C, F) {
    const O = C.oval, b = C.bags(), P = b.p, q = {};
    rail(C, P, 0, O.lap / 2, 0, -0.42); yield; rail(C, P, O.lap / 2, O.lap, 0, -0.42); yield;
    const cut = O.s2 - 0.658 * R, gapH = [PATH[0], PATH[1]], gapB = [O.lap - 186, O.lap - 180];
    rail(C, P, 0, gapH[0], W, 0.42); rail(C, P, gapH[1], cut, W, 0.42); yield;
    rail(C, P, O.s2, gapB[0], W, 0.42); yield; rail(C, P, gapB[1], O.lap, W, 0.42); yield;
    // the chute's own rails, and the board across its end
    const line = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2.6); for (let i = 0; i <= n; i++) { const x = mix(x0, x1, i / n), z = mix(z0, z1, i / n); P.rod(x, G - 0.1, z, x, G + 1.05, z, 0.035, WHITE, 5, 0.035, false); } for (const y of [0.55, 1.08]) P.rod(x0, G + y, z0, x1, G + y, z1, y > 1 ? 0.062 : 0.03, 0xfbf8ef, 7); C.site.fence(x0, z0, x1, z1, 0.25, 0, 1.15); };
    line(134.8, -2 * R + 0.1, XB + CHUTE, -2 * R + 0.1); line(XB, -2 * R - W - 0.1, XB + CHUTE, -2 * R - W - 0.1); line(XB + CHUTE + 0.2, -2 * R, XB + CHUTE + 0.2, -2 * R - W);
    yield;
    // ---- the distance poles, on the infield's side: how far it is to the post
    for (let k = 1; k <= 11; k++) {
      const s = O.lap - k * FUR / 2; O.local(s, -1.6, q); const quarter = k % 4 === 0, eighth = k % 2 === 0, col = quarter ? 0xc0282c : eighth ? 0x1f6b3a : 0x1c1c1c, h = eighth ? 5.4 : 3.2;
      const n = eighth ? 9 : 6; for (let i = 0; i < n; i++) P.rod(q.x, G + h * i / n, q.z, q.x, G + h * (i + 1) / n, q.z, 0.09, i & 1 ? 0xf7f3e6 : col, 10, 0.09, false);
      P.lathe(q.x, G + h, q.z, [[0.09, 0], [0.17, 0.08], [0.17, 0.2], [0.02, 0.34]], 10, col); C.site.solid(q.x - 0.12, q.x + 0.12, q.z - 0.12, q.z + 0.12, 0, h);
      if (eighth) { const lx = q.x, lz = q.z; b.s.at(lx, G + h - 0.75, lz, q.heading * -1 + PI, S => { S.board(0, 0, 0.13, 0.95, 0.55, T.furl[k / 2 - 1]); S.board(0, 0, -0.13, 0.95, 0.55, T.furl[k / 2 - 1], PI); }); P.at(lx, G + h - 0.75, lz, -q.heading + PI, B => B.box(0, 0, 0, 1.03, 0.63, 0.22, col)); }
    }
    yield;
    // ---- the post: inside, the pole with its glass; outside, its twin
    for (const [z, m] of [[-1.7, 1], [W + 0.95, 0]]) {
      for (let i = 0; i < 12; i++) P.rod(0, G + i * 0.6, z, 0, G + (i + 1) * 0.6, z, 0.11, i & 1 ? 0xfbf8ef : 0xc0282c, 12, 0.11, false);
      P.lathe(0, G + 7.2, z, [[0.11, 0], [0.2, 0.05], [0.3, 0.3], [0.2, 0.55], [0, 0.62]], 14, BRASS); C.site.solid(-0.15, 0.15, z - 0.15, z + 0.15, 0, 7);
      if (m) { P.box(0, 3.2, z - 0.2, 0.42, 3.4, 0.12, 0x23382c); P.in(LIT.half, B => B.quad([-0.17, 1.6, z - 0.13], [0.17, 1.6, z - 0.13], [0.17, 4.8, z - 0.13], [-0.17, 4.8, z - 0.13], 0xb8ccd6)); b.s.board(0, 5.9, z + 0.16, 2.6, 0.46, T.finish); P.box(0, 5.9, z + 0.08, 2.72, 0.58, 0.1, 0x7c1f22); }
    }
    // the line itself, a pale stripe raked through the dirt
    { const a = {}; for (const [s, d] of MASTS) { O.local(s, d, q); O.local(s, W / 2, a); mast(C, P, q.x, q.z, a.x, a.z); } for (const x of BACK) mast(C, P, x, -2 * R + 8, x, -2 * R - W / 2); }
    P.glow(field); C.lay(F, b, "rails", { cast: !PHONE }); yield;
  }

  // ================================================================== the stand
  // a stepped floor with its seats: segs(k) gives the stretches of row k, aisle(x) is true on a stair
  function tier(C, b, t, segs, aisles, seat, skirt) {
    const P = b.p, cutB = b.c, AW = 0.62;
    for (let k = 0; k < t.rows; k++) {
      const z = t.z + k * t.dep, y = t.y + k * t.rise, low = k ? y - t.rise : skirt;
      for (const [x0, x1] of segs(k)) {
        P.quad([x1, low, z], [x0, low, z], [x0, y, z], [x1, y, z], 0xa9a294); P.flat(x0, x1, z, z + t.dep, y, 0xc2bbac); C.site.plat(x0, x1, z, z + t.dep, y);
        const cuts = aisles.filter(a => a > x0 - 1 && a < x1 + 1); let p = x0 + 0.1;
        for (const a of [...cuts, null]) {
          const e = a == null ? x1 - 0.1 : a - AW; if (e - p > 0.6) {
            const n = Math.floor((e - p) / 0.54), m = (p + e) / 2, u0 = m - n * 0.27, u1 = m + n * 0.27, box = t.box && t.box(m, k), col = box ? 0x7c2a2c : seat;
            cutB.cut("pan", [u0, y + 0.44, z + 0.4], [u1, y + 0.44, z + 0.4], col, 0.4, [0, 0.03, 1]); cutB.cut("back", [u1, y + 0.45, z + 0.8], [u0, y + 0.45, z + 0.8], col, 0.46, [0, 0.98, 0.18]);
            cutB.in(LIT.on, B => B.cut("folk", [u1, y + 0.42, z + 0.6], [u0, y + 0.42, z + 0.6], 0xffffff, 0.98));
            for (let i = 0; i < n; i++) C.seats.push([u0 + (i + 0.5) * 0.54, y, z + 0.6, 0, -1]);
          }
          if (a != null) { P.box(a, y + t.rise / 4, z + t.dep * 0.78, AW * 2, t.rise / 2, t.dep * 0.44, 0xb3ac9c, 0, 0, 0, true); P.box(a, y + 0.012, z + 0.03, AW * 2, 0.03, 0.06, 0xd9b640, 0, 0, 0, true); p = a + AW; }
        }
      }
    }
  }
  const AISLES = Array.from({ length: 8 }, (_, i) => SX0 + i * 24).map(x => clamp(x, SX0 + 0.72, SX1 - 0.72));

  // a turned iron column with its brackets
  function column(P, x, z, y0, y1, r, hex, br) {
    P.lathe(x, y0, z, [[r * 1.9, 0], [r * 1.9, 0.18], [r * 1.25, 0.3], [r, 0.5], [r * 0.92, (y1 - y0) * 0.6], [r * 0.86, y1 - y0 - 0.5], [r * 1.5, y1 - y0 - 0.32], [r * 1.8, y1 - y0]], PHONE ? 7 : 10, hex);
    if (br) for (const s of [-1, 1]) { const pts = 5; for (let i = 0; i < pts; i++) { const a = i / pts * PI / 2, c = (i + 1) / pts * PI / 2, f = v => [x + s * br * (1 - Math.cos(v)), y1 - br + br * Math.sin(v)]; const p = f(a), q = f(c); P.bar(p[0], p[1], z, q[0], q[1], z, 0.09, hex, 0.09); } P.lathe(x + s * br * 0.55, y1 - br * 0.42, z, [[0, -0.05], [0.13, -0.05], [0.13, 0.05], [0, 0.05]], 8, hex); }
  }

  /* THE APRON: cast slabs, no two poured the same day, patched where they cracked; a band of pavers along the rail that a
     thousand race days have walked pale. Everything on it stands where people make for it. */
  const BARS = [-98, 27], AZ = 26.2, SEATS = [[-150, 37.4], [-132, 37.4], [-116, 37.4], [-82, 37.4], [-66, 37.4], [-30, 37.4], [-18, 37.4], [10, 37.4], [66, 30.5], [92, 30.5], [-160, 30.4], [-124, 30.4]];
  function* apron(C, b) {
    const f = b.f, P = b.p, S = C.site, xs = Array.from({ length: 53 }, (_, i) => -190 + i * 6 + (i ? 0.03 : 0)), zs = [AZ, 30.8, 35.4, 40];
    for (let i = 1; i < 53; i++) f.flat(xs[i] - 0.08, xs[i], AZ, 40, G + 0.02, 0x5f5a50); for (let j = 1; j < 4; j++) f.flat(-190, 128, zs[j] - 0.05, zs[j], G + 0.02, 0x5f5a50);
    for (let i = 0; i < 53; i++) for (let j = 0; j < 3; j++) { const v = hash(i, j * 7 + 3), k = lerpHex(lerpHex(0xa79f90, 0x8d867a, v), 0x9c8f7c, hash(j, i) * 0.5); f.flat(xs[i], i < 52 ? xs[i + 1] - 0.08 : 128, zs[j], zs[j + 1] - 0.05, G + 0.02, k); if (v > 0.86) b.d.flat(xs[i] + 1 + v * 2, xs[i] + 2.6 + v * 2, zs[j] + 0.8, zs[j] + 2.4, G + 0.026, 0x89847a); }
    // rust below the downpipes, drink below the bars, and what a crowd's shoes leave
    const stain = (x, z, r, hex, n) => { if (Math.hypot(x - 80, z - 36.5) > 8.6) for (let i = 0; i < 9; i++) { const e = q => { const a = q / 9 * 2 * PI, k = r * (0.7 + 0.45 * hash(q % 9, n)); return [x + Math.cos(a) * k, G + 0.028, z + Math.sin(a) * k * 0.8]; }; b.d.tri([x, G + 0.028, z], e(i + 1), e(i), hex); } };
    for (let i = 0; i < 44; i++) stain(-186 + hash(i, 71) * 308, AZ + 0.8 + hash(i, 72) * 12, 0.25 + hash(i, 73) * 0.7, [0x8b8579, 0x938a7b, 0x827a6d][i % 3], i);
    yield;
    b.r.sheet(106, 4, (i, j, o) => { const d = 1 - j / 4; o.x = -190 + i * 3; o.y = G + 0.024; o.z = mix(W + 0.7, AZ, d); o.hex = lerpHex(0x9b6a56, 0xb39a86, clamp((d < 0.1 || d > 0.95 ? 0.1 : 0.55) + (hash(i, j) - 0.5) * 0.4, 0, 1)); });
    b.d.flat(-190, 128, AZ - 0.06, AZ + 0.12, G + 0.03, 0xc9a94a);
    // two bars, each a counter under a striped awning
    for (const x of BARS) {
      P.box(x, 0.56, 36.6, 4.6, 1.12, 0.7, GREEN); P.box(x, 1.14, 36.55, 4.9, 0.07, 0.95, OAK); P.box(x, 0.2, 36.22, 4.6, 0.12, 0.04, BRASS); P.box(x, 1.05, 38.9, 4.6, 2.1, 0.5, 0x3a2216); S.solid(x - 2.45, x + 2.45, 36.1, 37.05, 0, 1.2); S.solid(x - 2.3, x + 2.3, 38.6, 39.2, 0, 2.2);
      for (const s of [-2.5, 2.5]) for (const z of [35.7, 39.1]) P.rod(x + s, 0, z, x + s, 2.9, z, 0.045, WHITE, 6);
      for (let i = 0; i < 10; i++) { const a = x - 2.8 + i * 0.56, c = i & 1 ? 0xf1ece0 : 0x2a5a3c, e = a + 0.56; P.quad([a, 2.75, 35.2], [a, 3.35, 37.4], [e, 3.35, 37.4], [e, 2.75, 35.2], c); P.quad([a, 3.35, 37.4], [a, 2.75, 39.6], [e, 2.75, 39.6], [e, 3.35, 37.4], c); P.quad([a, 2.75, 35.2], [e, 2.75, 35.2], [e, 2.5, 35.2], [a, 2.5, 35.2], c); }
      P.in(LIT.dim, B => { for (let i = 0; i < 9; i++) for (const y of [1.5, 1.9]) B.lathe(x - 2 + i * 0.5, y, 38.62, [[0.045, 0], [0.045, 0.2], [0.018, 0.26], [0.018, 0.33]], 6, [0x4c2a12, 0x2c4a2c, 0xb8893c][(i + (y > 1.6 ? 1 : 0)) % 3]); for (const y of [1.48, 1.88]) B.box(x, y, 38.62, 4.4, 0.03, 0.2, OAK); });
      b.s.board(x, 2.3, 35.17, 2.6, 0.4, T.beer, PI); for (let i = 0; i < 6; i++) P.lathe(x - 1.9 + i * 0.75, 1.175, 36.4 + hash(i, x) * 0.3, [[0.034, 0], [0.043, 0.15]], 7, i % 3 ? 0xd9a53a : 0xe9e4d8);
      for (let i = 0; i < 3; i++) P.lathe(x + 3.1, i > 1 ? 0.62 : 0, 37 + (i % 2) * 0.62 + (i > 1 ? 0.3 : 0), [[0.24, 0], [0.28, 0.12], [0.28, 0.48], [0.24, 0.6], [0, 0.6]], 12, 0x9ba3a3); S.solid(x + 2.8, x + 3.4, 36.7, 38, 0, 1.2);
      C.post(x - 0.6, 37.8, G + 0.02, 0, -1, { job: "Bartender", outfit: 0xf0ede4 });
      for (const [u, v] of [[-4.6, 33.4], [4.8, 33.2], [0.6, 32.2]]) { P.lathe(x + u, G, v, [[0.3, 0], [0.3, 0.03], [0.04, 0.07], [0.04, 1.06]], 10, IRON); P.lathe(x + u, G + 1.06, v, [[0.36, 0], [0.38, 0.03], [0, 0.031]], 14, OAK); S.solid(x + u - 0.28, x + u + 0.28, v - 0.28, v + 0.28, 0, 1.1); for (let i = 0; i < 3; i++) P.lathe(x + u + (hash(i, u) - 0.5) * 0.4, G + 1.092, v + (hash(i, v) - 0.5) * 0.4, [[0.034, 0], [0.043, 0.15]], 7, i ? 0xd9a53a : 0xe9e4d8); knot(C, x + u, v, 0.78, 3 + (i3(u) % 2), 0); }
      for (let i = 0; i < 4; i++) C.standing.push([x - 1.5 + i * 0.95 + hash(i, 9) * 0.2, G + 0.02, 35.65 - (i % 2) * 0.1, (hash(i, 8) - 0.5) * 0.5, 1]);
    }
    yield;
    // benches that face the track, bins that want emptying
    for (const [x, z] of SEATS) { for (let k = 0; k < 4; k++) P.box(x, 0.47, z - 0.18 + k * 0.125, 2.2, 0.035, 0.1, GREEN); for (let k = 0; k < 3; k++) P.box(x, 0.62 + k * 0.13, z + 0.29 + k * 0.03, 2.2, 0.1, 0.03, GREEN); for (const s of [-0.95, 0, 0.95]) { P.box(x + s, 0.24, z + 0.02, 0.05, 0.48, 0.42, IRON); P.bar(x + s, 0.5, z + 0.26, x + s, 0.94, z + 0.38, 0.05, IRON); } S.solid(x - 1.1, x + 1.1, z - 0.25, z + 0.36, 0, 0.5); for (let i = 0; i < 3; i++) if (hash(i, x) < 0.7) C.seats.push([x - 0.7 + i * 0.7, G + 0.02, z + 0.02, 0, -1]); }
    for (const [x, z] of [[-141, 37.2], [-90, 38], [-74, 28.2], [-36, 28], [-24, 37.6], [4, 28.2], [18, 38], [40, 28.4], [89.8, 30.4], [-107, 28.2]]) { P.lathe(x, G, z, [[0.26, 0], [0.3, 0.8], [0.33, 0.84], [0.33, 0.9], [0.27, 0.9], [0.24, 0.7], [0, 0.72]], 12, GREEN); S.solid(x - 0.28, x + 0.28, z - 0.28, z + 0.28, 0, 0.9); for (let i = 0; i < 5; i++) P.box(x + (hash(i, x) - 0.5) * 0.3, G + 0.86 + hash(i, 4) * 0.1, z + (hash(i, z) - 0.5) * 0.3, 0.12, 0.1, 0.12, [0xe9e4d8, 0xc2452f, 0xd9b64a, 0xe9e4d8, 0x8fa9bf][i], hash(i, 5) * 3, hash(i, 6)); }
  }
  const i3 = v => Math.abs(Math.round(v * 10));
  // n people in a ring about a place, open toward the track, so that no one stands with his back to a race
  function knot(C, x, z, r, n, seed) { const t = hash(i3(x), i3(z) + (seed || 0)) * 0.5; for (let i = 0; i < n; i++) { const a = -0.35 + t + (PI + 0.5) * (i + 0.5) / n + (hash(i, i3(x + z)) - 0.5) * 0.25, u = Math.cos(a), v = Math.sin(a); C.standing.push([x + u * r, G + 0.02, z + v * r, -u * 0.8, -v - 0.25].concat(hash(i, i3(z)) < 0.6 ? ["talk"] : [])); } }
  function* stand(C, F) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site, crowdSeg = k => { const L2 = []; let x = SX0; if (LOW.y + k * LOW.rise < 3.7) for (const [a, e] of TUN) { L2.push([x, a]); x = e; } L2.push([x, SX1]); return L2; };
    // ---- the apron, brick by the rail and three broad steps up to the seats
    yield* apron(C, b);
    b.f.flat(PATH[0], PATH[1], W + 0.5, 90, G + 0.035, 0x7a5a3e); S.plat(-190, 128, W + 0.7, 40, G + 0.02);
    // ---- the lower tier and its front wall
    LOW.box = (x, k) => k < 4 && Math.abs(x) < 27;
    tier(C, b, LOW, crowdSeg, AISLES, 0x2f5a3c, G); yield;
    const wallTop = LOW.y + 0.95; let x = SX0;
    for (const a of [...AISLES.map(v => [v - 0.62, v + 0.62, 1]), ...TUN.map(t => [t[0], t[1], 0]), [SX1, SX1, 0]].sort((p, q) => p[0] - q[0])) {
      if (a[0] - x > 0.1) { P.box((x + a[0]) / 2, (G + LOW.y) / 2 + 0.1, LOW.z - 0.1, a[0] - x, LOW.y - G + 0.2, 0.2, BRICK); P.box((x + a[0]) / 2, LOW.y + 0.24, LOW.z - 0.1, a[0] - x, 0.09, 0.3, STONE); X.cut("iron", [a[0], LOW.y + 0.28, LOW.z - 0.1], [x, LOW.y + 0.28, LOW.z - 0.1], IRON, 0.72); S.solid(x, a[0], LOW.z - 0.2, LOW.z, 0, wallTop); }
      if (a[2]) for (let i = 0; i < 4; i++) { const h = (LOW.y - G) * (i + 1) / 5; P.box((a[0] + a[1]) / 2, G + h / 2, LOW.z - 1.4 + i * 0.35 + 0.18, 1.24, h, 0.36, STONE); S.plat(a[0], a[1], LOW.z - 1.4 + i * 0.35, LOW.z - 1.4 + (i + 1) * 0.35, G + h); }
      x = Math.max(x, a[1]);
    }
    // ---- the two ways in under the seats
    for (const [a, e] of TUN) {
      for (const [w, s] of [[a, -1], [e, 1]]) { P.box(w + s * 0.12, 1.75, 45.6, 0.24, 3.5, 11.2, BRICK); S.solid(w + Math.min(0, s * 0.24), w + Math.max(0, s * 0.24), 40, 51.2, 0, 3.4); }
      P.in(LIT.dim, B => B.box((a + e) / 2, 3.3, 48.9, e - a, 0.16, 5.4, CREAM)); b.f.flat(a, e, 39.8, 51.3, 0.07, 0x8d877a); S.plat(a, e, 39.8, 51.3, 0.07);
      P.box((a + e) / 2, 3.62, 46.16, e - a + 0.4, 0.72, 0.24, GREEN); b.s.board((a + e) / 2, 3.62, 46.03, 3.6, 0.56, T.bet, PI); P.in(LIT.on, B => B.box((a + e) / 2, 3.18, 48.6, 0.3, 0.06, 3.6, 0xfff0cc));
      X.cut("iron", [e, LOW.y + LOW.rise * 7 + 0.35, 46.25], [a, LOW.y + LOW.rise * 7 + 0.35, 46.25], IRON, 0.9); S.solid(a, e, 46.15, 46.35, 3.4, 4.6);
      for (let k = 0; k < 7; k++) for (const w of [a, e]) { const z = LOW.z + k * 0.9, y = LOW.y + k * LOW.rise; X.cut("iron", [w, y, z], [w, y + LOW.rise, z + 0.9], IRON, 0.85); } for (const w of [a, e]) S.solid(w - 0.08, w + 0.08, 40, 46.3, 1.2, 4.4);
    }
    yield;
    // ---- boxes for the owners, in front of the post
    for (let x2 = -26.7; x2 < 27; x2 += 2.67) if (!TUN.some(t => x2 > t[0] - 0.4 && x2 < t[1] + 0.4)) { const y = LOW.y + 0.62, e = 3 * LOW.rise; P.bar(x2, y, LOW.z + 0.12, x2, y + e, LOW.z + 3.5, 0.045, BRASS); P.bar(x2, y - 0.3, LOW.z + 0.12, x2, y + e - 0.3, LOW.z + 3.5, 0.025, DKGREEN); for (let k = 0; k < 4; k++) P.rod(x2, LOW.y + k * LOW.rise, LOW.z + 0.14 + k * 1.12, x2, y + k * LOW.rise, LOW.z + 0.14 + k * 1.12, 0.02, DKGREEN, 6); }
    // ---- the gallery behind the lower tier, and the upper floor's underside
    const zc = LOW.z + LOW.rows * LOW.dep; P.flat(SX0, SX1, zc, 75, DECK, 0xb7b0a0); S.plat(SX0, SX1, zc, 75, DECK, { thick: 0.5 }); P.quad([SX1, DECK - LOW.rise, zc], [SX0, DECK - LOW.rise, zc], [SX0, DECK, zc], [SX1, DECK, zc], 0xa9a294);
    P.in(LIT.dim, B => { B.quad([SX0, 10.6, 49], [SX1, 10.6, 49], [SX1, 10.6, 75], [SX0, 10.6, 75], CREAM); for (let i = 0; i <= NB; i++) B.box(SX0 + i * BAY, 10.42, 62, 0.22, 0.34, 26, WHITE); for (const z of [50.2, 59.6, 68]) B.box((SX0 + SX1) / 2, 10.42, z, SX1 - SX0, 0.34, 0.24, WHITE); });
    for (let i = 0; i < NB; i++) P.in(LIT.lamp, B => B.lathe(SX0 + (i + 0.5) * BAY, 10.1, 57.6, [[0, 0], [0.2, 0.02], [0.22, 0.14], [0.05, 0.3]], 10, 0xffe9bf));
    yield;
    // ---- the upper tier: its front aisle, its rows, the panelled front hung with a fringe
    P.flat(SX0, SX1, 49, UP.z, UPF, 0xb7b0a0); S.plat(SX0, SX1, 49, UP.z, UPF, { thick: 0.4 }); UP.box = null;
    tier(C, b, UP, () => [[SX0, SX1]], AISLES, 0x2f5a3c, UPF); yield;
    const face = (z, y0, y1, hex) => P.box((SX0 + SX1) / 2, (y0 + y1) / 2, z, SX1 - SX0, y1 - y0, 0.18, hex);
    face(48.95, 10.35, 11.55, WHITE); face(48.86, 11.5, 11.62, GREEN); face(48.86, 10.32, 10.44, GREEN); X.cut("valance", [SX1, 9.72, 48.84], [SX0, 9.72, 48.84], WHITE); X.cut("iron", [SX1, 11.6, 48.95], [SX0, 11.6, 48.95], WHITE, 0.62); S.solid(SX0, SX1, 48.85, 49.1, UPF, 12.2);
    for (let i = 0; i < NB * 2; i++) { const px = SX0 + (i + 0.5) * BAY / 2; P.box(px, 10.95, 48.85, BAY / 2 - 0.5, 0.72, 0.04, CREAM); P.box(px, 10.95, 48.83, BAY / 2 - 0.9, 0.44, 0.04, i % 2 ? GREEN : 0xd8c79a); }
    // ---- columns
    for (let i = 0; i <= NB; i++) {
      const cx = SX0 + i * BAY, k = Math.floor((50.2 - LOW.z) / LOW.dep), near = TUN.some(t => cx > t[0] - 0.3 && cx < t[1] + 0.3); if (!near) { column(P, cx, 50.2, LOW.y + k * LOW.rise, 10.3, 0.15, GREEN, 1.5); S.solid(cx - 0.17, cx + 0.17, 50.03, 50.37, 4, 10.3); }
      column(P, cx, 59.6, DECK, 10.3, 0.15, GREEN, 1.1); S.solid(cx - 0.17, cx + 0.17, 59.43, 59.77, DECK, 10.3); column(P, cx, 49.75, UPF, 21.6, 0.13, GREEN, 1.7); S.solid(cx - 0.14, cx + 0.14, 49.6, 49.9, UPF, 21);
      if (!(i & 1)) column(P, cx, 60.2, UP.y + 10 * UP.rise, 27.6, 0.15, GREEN, 2);
    }
    yield;
    // ---- the back of the upper tier: the press room's windows
    P.box((SX0 + SX1) / 2, 19.4, 63.75, SX1 - SX0, 5.2, 0.24, WHITE); S.solid(SX0, SX1, 63.6, 63.9, 11, 22);
    for (let i = 0; i < NB; i++) for (const dx of [-1.9, 1.9]) { const wx = SX0 + (i + 0.5) * BAY + dx; P.in(LIT.low, B => B.box(wx, 19.7, 63.62, 2.6, 1.3, 0.04, hash(i, dx) < 0.6 ? 0xd9c78f : 0x55636b)); P.box(wx, 19, 63.55, 2.9, 0.1, 0.16, GREEN); P.box(wx, 20.4, 63.55, 2.9, 0.12, 0.14, GREEN); P.box(wx, 19.7, 63.56, 0.06, 1.3, 0.06, WHITE); }
    // ---- the gable ends
    for (const [ex, s] of [[SX0, -1], [SX1, 1]]) {
      P.box(ex + s * 0.12, 8.6, 69.5, 0.24, 21.2, 11.2, WHITE); S.solid(Math.min(ex, ex + s * 0.24), Math.max(ex, ex + s * 0.24), 64, 75, 0, 19); P.box(ex + s * 0.14, 2.6, 57.6, 0.28, 5.2, 12.8, BRICK); S.solid(Math.min(ex, ex + s * 0.24), Math.max(ex, ex + s * 0.24), 51.2, 64, 0, DECK - 0.3);
      const pts = [[40, G], [40, LOW.y], [51.2, LOW.y + 12 * LOW.rise], [51.2, G]]; const q = pts.map(p => [ex + s * 0.02, p[1], p[0]]); s < 0 ? P.quad(q[3], q[2], q[1], q[0], BRICK) : P.quad(q[0], q[1], q[2], q[3], BRICK);
      for (let k = 0; k < LOW.rows; k++) X.cut("iron", [ex, LOW.y + k * LOW.rise, LOW.z + k * 0.9], [ex, LOW.y + (k + 1) * LOW.rise, LOW.z + (k + 1) * 0.9], IRON, 0.95); S.solid(ex - 0.08, ex + 0.08, 40, 56, 1, 8.4);
      for (let k = 0; k < UP.rows; k++) { const z = UP.z + k * 0.9, y = UP.y + k * UP.rise; P.box(ex + s * 0.06, y + 0.35, z + 0.45, 0.12, UP.rise + 1.2, 0.92, WHITE); } S.solid(ex - 0.1, ex + 0.1, 51.8, 63.6, 11, 18.4);
    }
    C.lay(F, b, "stand"); yield;
  }

  // ================================================================== the roof: slate, a clock gable, two spires
  function* roofs(C, F) {
    const b = C.bags(), P = b.p, X = b.c, E = EAVE, ox0 = SX0 - 5.6, ox1 = SX1 + 5.6, slate = (i, j) => { const v = hash(i * 1.7, j * 3.1); return v < 0.12 ? 0x525c62 : v < 0.3 ? 0x3d4852 : v < 0.42 ? 0x4c5a58 : SLATE; };
    // the two long slopes, hipped at the ends, in courses that lap
    const N = PHONE ? 14 : 24, slope = (za, ya, dir) => { for (let j = 0; j < N; j++) { const k0 = j / N, k1 = (j + 1.04) / N, at = k => ({ z: mix(za, E.zr, k), y: mix(ya, E.yr, k), x0: ox0 + HIP * k, x1: ox1 - HIP * k }), p = at(k0), q = at(Math.min(1, k1)), m = 28; for (let i = 0; i < m; i++) { const f = u => u / m, a = [mix(p.x0, p.x1, f(i)), p.y + 0.07, p.z], c = [mix(p.x0, p.x1, f(i + 1)), p.y + 0.07, p.z], d = [mix(q.x0, q.x1, f(i + 1)), q.y, q.z], e = [mix(q.x0, q.x1, f(i)), q.y, q.z]; dir > 0 ? P.quad(a, c, d, e, slate(i, j)) : P.quad(c, a, e, d, slate(i, j + 40)); } } };
    P.lit = LIT.half; slope(E.zf, E.yf, -1); slope(E.zb, E.yb, 1); yield;
    for (const [ex, s] of [[ox0, 1], [ox1, -1]]) for (let j = 0; j < N; j++) { const k0 = j / N, k1 = Math.min(1, (j + 1.04) / N), at = k => [ex + s * HIP * k, k], z = (k, f) => mix(f ? E.zb : E.zf, E.zr, k), y = (k, f) => mix(f ? E.yb : E.yf, E.yr, k); const a = [at(k0)[0], y(k0, 0) + 0.07, z(k0, 0)], c = [at(k0)[0], y(k0, 1) + 0.07, z(k0, 1)], d = [at(k1)[0], y(k1, 1), z(k1, 1)], e = [at(k1)[0], y(k1, 0), z(k1, 0)]; s > 0 ? P.quad(a, c, d, e, slate(j, 7)) : P.quad(c, a, e, d, slate(j, 9)); }
    P.lit = LIT.flood;
    // boards under it, rafters, gutters, the fringe, the ridge
    P.in(LIT.dim, B => { B.quad([ox0, E.yf - 0.12, E.zf], [ox1, E.yf - 0.12, E.zf], [ox1 - HIP, E.yr - 0.3, E.zr], [ox0 + HIP, E.yr - 0.3, E.zr], CREAM); B.quad([ox0, E.yb - 0.12, E.zb], [ox0 + HIP, E.yr - 0.3, E.zr], [ox1 - HIP, E.yr - 0.3, E.zr], [ox1, E.yb - 0.12, E.zb], CREAM);
      for (let i = 0; i <= NB; i++) { const x = SX0 + i * BAY, k = clamp((Math.min(x - ox0, ox1 - x)) / HIP, 0.3, 1); B.bar(x, E.yf - 0.24, E.zf + 0.1, x, mix(E.yf, E.yr, k) - 0.5, mix(E.zf, E.zr, k), 0.24, WHITE); B.bar(x, 21.7, 49.75, x, 21.7, 63.6, 0.2, WHITE); if (k === 1) B.bar(x, 21.7, E.zr, x, E.yr - 0.5, E.zr, 0.16, WHITE); } });
    for (const [z, y] of [[E.zf, E.yf], [E.zb, E.yb]]) { P.rod(ox0, y - 0.05, z, ox1, y - 0.05, z, 0.14, GREEN, 8); P.box((ox0 + ox1) / 2, y - 0.28, z + (z < 60 ? 0.12 : -0.12), ox1 - ox0, 0.32, 0.1, WHITE); } for (const x of [ox0, ox1]) { P.bar(x, E.yf - 0.05, E.zf, x, E.yf - 0.05, 60, 0.26, GREEN); P.bar(x, E.yf - 0.05, 60, x, E.yb - 0.05, E.zb, 0.26, GREEN); }
    X.cut("valance", [ox1, E.yf - 1.02, E.zf + 0.06], [ox0, E.yf - 1.02, E.zf + 0.06], WHITE); X.cut("valance", [ox0, E.yb - 1.02, E.zb - 0.06], [ox1, E.yb - 1.02, E.zb - 0.06], WHITE); for (const x of [ox0, ox1]) X.cut("valance", [x, E.yf - 1, E.zf], [x, E.yb - 1, E.zb], WHITE);
    P.box((ox0 + ox1) / 2, E.yr + 0.08, E.zr, ox1 - ox0 - 2 * HIP, 0.3, 0.5, 0x6d5f4a); for (let x = ox0 + HIP + 2; x < ox1 - HIP; x += 2.4) if (Math.abs(x - MID) > 11 && Math.abs(Math.abs(x - MID) - 17) > 4) P.lathe(x, E.yr + 0.2, E.zr, [[0.06, 0], [0.05, 0.4], [0.16, 0.55], [0.02, 0.85]], 6, GREEN);
    for (const [x, s] of [[ox0, 1], [ox1, -1]]) for (const [z, y] of [[E.zf, E.yf], [E.zb, E.yb]]) P.bar(x, y + 0.08, z, x + s * HIP, E.yr + 0.08, E.zr, 0.3, 0x6d5f4a);
    yield;
    // ---- gables, front and back: [middle, half width, how far it stands out, its height]
    const gable = (cx, hw, top, z0, dir, big) => {
      const y0 = (dir < 0 ? E.yf : E.yb) - 0.1, zf = z0, back = E.zr, n = PHONE ? 7 : 12, lap = 0.5;
      for (const s of [-1, 1]) for (let j = 0; j < n; j++) { const k0 = j / n, k1 = Math.min(1, (j + 1.05) / n), p = k => [cx + s * (hw + lap) * (1 - k), mix(y0 - 0.2, top, k)], a = p(k0), c = p(k1), zz = zf + dir * 0.7; const q = [[a[0], a[1] + 0.06, zz], [a[0], a[1] + 0.06, back], [c[0], c[1], back], [c[0], c[1], zz]]; P.in(LIT.half, B => (s * dir < 0 ? B.quad(q[1], q[0], q[3], q[2], slate(j, cx)) : B.quad(q[0], q[1], q[2], q[3], slate(j, cx)))); const u = q.map(v => [v[0], v[1] - 0.16, v[2]]); s * dir < 0 ? P.quad(u[0], u[1], u[2], u[3], CREAM) : P.quad(u[1], u[0], u[3], u[2], CREAM); }
      // the face: boards, its trim, a window or the clock
      const t = [[cx - hw, y0, zf], [cx + hw, y0, zf], [cx, top - 0.3, zf]]; dir > 0 ? P.tri(t[0], t[1], t[2], WHITE) : P.tri(t[1], t[0], t[2], WHITE);
      const rows = Math.floor((top - y0) / 0.42); for (let i = 1; i < rows; i++) { const w = hw * (1 - i / rows) * 2; P.box(cx, y0 + i * (top - y0) / rows, zf + dir * 0.02, w, 0.045, 0.05, 0xd9d2c0); }
      for (const s of [-1, 1]) { P.bar(cx + s * (hw + lap), y0 - 0.25, zf + dir * 0.74, cx, top, zf + dir * 0.74, 0.36, GREEN); P.bar(cx + s * (hw + lap), y0 - 0.62, zf + dir * 0.7, cx, top - 0.42, zf + dir * 0.7, 0.16, 0xd8c79a); }
      P.box(cx, y0 - 0.02, zf + dir * 0.1, hw * 2 + 0.6, 0.34, 0.36, GREEN); P.lathe(cx, top - 0.1, zf + dir * 0.74, [[0.16, 0], [0.1, 0.5], [0.26, 0.8], [0.12, 1.1], [0.02, 1.9]], 8, BRASS);
      const cy = y0 + (top - y0) * (big ? 0.4 : 0.34), r = big ? 1.75 : 0.95;
      P.at(cx, cy, zf + dir * 0.03, dir > 0 ? 0 : PI, B => { for (let i = 0; i < 20; i++) { const a = i / 20 * 2 * PI, c = (i + 1) / 20 * 2 * PI; B.bar(Math.cos(a) * r, Math.sin(a) * r, 0.06, Math.cos(c) * r, Math.sin(c) * r, 0.06, big ? 0.24 : 0.16, GREEN); } if (!big) { B.in(LIT.lamp, D => D.at(0, 0, 0.03, 0, E2 => { for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI, c = (i + 1) / 12 * 2 * PI; E2.tri([0, 0, 0], [Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(c) * r, Math.sin(c) * r, 0], 0xe9cf8e); } })); for (const a of [0, PI / 4, PI / 2, -PI / 4]) B.bar(-Math.cos(a) * r, -Math.sin(a) * r, 0.07, Math.cos(a) * r, Math.sin(a) * r, 0.07, 0.07, WHITE); } });
      if (big) { b.s.in(LIT.lamp - 5, B => B.board(cx, cy, zf + dir * 0.08, r * 2, r * 2, T.clock, dir > 0 ? 0 : PI)); if (dir < 0) b.s.board(cx, y0 + 0.72, zf + dir * 0.09, 11.5, 1.35, T.name, PI, 0x2c4a38); else b.s.board(cx, y0 + 0.72, zf + dir * 0.09, 11.5, 1.35, T.name, 0, 0x2c4a38); }
    };
    gable(MID, 10.5, 31.6, E.zf - 0.9, -1, true); gable(MID, 10.5, 31.6, E.zb + 0.9, 1, true); for (const x of [-98, 26]) { gable(x, 5.4, 26.2, E.zf - 0.5, -1); gable(x, 5.4, 26.2, E.zb + 0.5, 1); }
    yield;
    // ---- the spires
    for (const x of [MID - 17, MID + 17]) {
      const z = E.zr, a0 = PI / 8, y = 26;
      P.box(x, y + 1.6, z, 6.6, 6.2, 6.6, WHITE); for (const [w, h, yy, c] of [[7.1, 0.4, 4.6, GREEN], [7.5, 0.22, 4.95, WHITE]]) P.box(x, y + yy, z, w, h, w, c);
      for (let q = 0; q < 4; q++) P.at(x, y, z, q * PI / 2, B => { for (let i = 0; i < 9; i++) B.box(0, 1.5 + i * 0.28, 3.31, 2.2, 0.05, 0.16, 0xc9c2b0, 0, 0.5); B.box(0, 2.7, 3.3, 2.5, 2.9, 0.06, 0x56645c); for (const s of [-1, 1]) { B.box(s * 1.3, 2.7, 3.36, 0.16, 3.1, 0.12, GREEN); B.box(s * 3.2, 1.6, 3.2, 0.42, 6.1, 0.42, CREAM); } B.box(0, 4.24, 3.36, 2.8, 0.18, 0.16, GREEN); });
      // the lantern: eight posts, arches, a glow in it
      P.lathe(x, y + 5, z, [[3.7, 0], [3.7, 0.3], [3.2, 0.5], [3.2, 0.9]], 8, WHITE, true, a0); for (let i = 0; i < 8; i++) { const a = a0 + i * PI / 4, c = a0 + (i + 1) * PI / 4, px = x + Math.cos(a) * 2.95, pz = z + Math.sin(a) * 2.95, qx = x + Math.cos(c) * 2.95, qz = z + Math.sin(c) * 2.95; P.rod(px, y + 5.8, pz, px, y + 9.3, pz, 0.2, WHITE, 8); P.rod((px + qx) / 2, y + 8.7, (pz + qz) / 2, px, y + 7.9, pz, 0.08, GREEN, 5); P.rod((px + qx) / 2, y + 8.7, (pz + qz) / 2, qx, y + 7.9, qz, 0.08, GREEN, 5); P.bar(px, y + 6.6, pz, qx, y + 6.6, qz, 0.12, GREEN); X.cut("iron", [px, y + 5.85, pz], [qx, y + 5.85, qz], GREEN, 0.8); }
      P.in(LIT.lamp, B => B.lathe(x, y + 6.1, z, [[0, 0], [0.5, 0.1], [0.62, 0.8], [0.3, 1.5], [0, 1.6]], 10, 0xffdf9a)); P.lathe(x, y + 9.2, z, [[3.2, 0], [3.7, 0.2], [3.7, 0.5], [3.95, 0.6], [3.95, 0.78]], 8, [WHITE, GREEN, WHITE, GREEN], true, a0);
      const sp = []; for (let i = 0; i <= 10; i++) { const k = i / 10; sp.push([3.9 * Math.pow(1 - k, 1.55) + 0.1, k * 15.5]); } P.lathe(x, y + 9.95, z, sp, 8, [SLATE, 0x3d4852, SLATE, 0x505c62], true, a0); for (let i = 0; i < 8; i++) { const a = a0 + i * PI / 4; for (let j = 0; j < 10; j++) P.rod(x + Math.cos(a) * sp[j][0], y + 9.95 + sp[j][1], z + Math.sin(a) * sp[j][0], x + Math.cos(a) * sp[j + 1][0], y + 9.95 + sp[j + 1][1], z + Math.sin(a) * sp[j + 1][0], 0.06, 0x6d7a78, 4, 0.05, false); }
      P.lathe(x, y + 25.3, z, [[0.12, 0], [0.12, 0.3], [0.5, 0.7], [0.5, 1], [0.1, 1.4], [0.07, 4.2], [0.18, 4.35], [0, 4.6]], 10, BRASS);
      P.sheet(8, 3, (i, j, o) => { const u = i / 8, v = j / 3; o.x = x + 0.1 + u * 3.1; o.y = y + 28.1 + v * 1.1 * (1 - u * 0.55) + u * 0.25; o.z = z + Math.sin(u * 5) * 0.22 * u; }, 0xb8272d); P.sheet(8, 3, (i, j, o) => { const u = 1 - i / 8, v = j / 3; o.x = x + 0.1 + u * 3.1; o.y = y + 28.1 + v * 1.1 * (1 - u * 0.55) + u * 0.25; o.z = z + Math.sin(u * 5) * 0.22 * u; }, 0xb8272d);
    }
    yield;
    // ---- the stewards' box over the post, with the finish camera; lamps along the eave
    P.box(0, 22.9, 46.2, 7.4, 3, 4.6, WHITE); P.box(0, 24.6, 46.2, 8.2, 0.3, 5.4, GREEN); P.box(0, 21.35, 46.2, 7.8, 0.2, 5, GREEN); P.in(LIT.low, B => B.box(0, 23.3, 43.87, 6.8, 1.5, 0.06, 0xcfdcd6)); for (let i = 0; i < 6; i++) P.box(-3.4 + i * 1.36, 23.3, 43.82, 0.1, 1.6, 0.1, GREEN); b.s.board(0, 22.1, 43.86, 3.2, 0.5, T.stew, PI); P.box(0, 25.3, 45, 0.7, 0.6, 1, 0x2a2f33); P.rod(0, 25.3, 44.5, 0, 25.2, 44, 0.2, 0x101214, 10);
    for (let i = 0; i < 14; i++) { const x = SX0 + 6 + i * 12, y = E.yf + 0.9; if (Math.abs(x) < 6 || Math.abs(x - MID) < 11) continue; P.bar(x, E.yf, E.zf + 0.6, x, y, E.zf - 0.4, 0.14, IRON); for (const s of [-0.5, 0.5]) { P.box(x + s, y, E.zf - 0.6, 0.72, 0.62, 0.4, 0x3a4044, 0, 0.7); P.in(LIT.lamp, B => B.box(x + s, y - 0.13, E.zf - 0.77, 0.6, 0.5, 0.1, 0xfffbe8, 0, 0.7)); } C.lamps.push({ x, z: E.zf - 0.6, y, far: true }); }
    b.p.glow(() => 0.1); b.c.glow(() => 0.1); C.lay(F, b, "roof"); yield;
  }

  // ================================================================== behind the stand: its street front, and the stairs at each end
  function* rear(C, F) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site, Z = 75, DOORS = [[-53.6, -50.4], [-37.6, -34.4], [-5.6, -2.4]];
    const inHall = x => x > HALL.x0 && x < HALL.x1;
    // the wall in three storeys; the hall's own bays are open where its doors and windows are
    const lowHoles = [], bays = Array.from({ length: NB }, (_, i) => SX0 + (i + 0.5) * BAY), doorAt = x => DOORS.find(d => d[1] > x - 3.6 && d[0] < x + 3.6);
    for (const x of bays) { const d = doorAt(x); if (d) lowHoles.push([d[0], d[1], 0, 3.1]); else if (inHall(x)) for (const dx of [-2, 2]) lowHoles.push([x + dx - 1, x + dx + 1, 1.05, 3.3]); }
    P.wall("x", SX0, SX1, Z, 0.34, 0, 5.3, BRICK, lowHoles, S); P.box((SX0 + SX1) / 2, 5.42, Z + 0.1, SX1 - SX0 + 0.6, 0.3, 0.7, STONE); P.box((SX0 + SX1) / 2, 0.3, Z + 0.06, SX1 - SX0 + 0.3, 0.6, 0.4, STONE);
    for (const d of DOORS) P.box((d[0] + d[1]) / 2, 0.3, Z + 0.06, 3.2, 0.62, 0.5, STONE, 0, 0, 0, true);
    P.box((SX0 + SX1) / 2, 12.3, Z, SX1 - SX0, 13.6, 0.3, WHITE); for (const [y, h, d, c] of [[10.9, 0.26, 0.5, CREAM], [18.6, 0.5, 0.8, WHITE], [18.98, 0.2, 1.2, GREEN]]) P.box((SX0 + SX1) / 2, y, Z + d / 2 - 0.1, SX1 - SX0 + 0.4, h, d, c);
    for (let i = 0; i <= NB; i++) { const x = SX0 + i * BAY; P.box(x, 2.6, Z + 0.24, 0.7, 5.2, 0.3, 0x7d4030); P.box(x, 12.1, Z + 0.22, 0.5, 13, 0.2, CREAM); P.box(x, 18.1, Z + 0.3, 0.8, 0.5, 0.4, CREAM); }
    yield;
    const pane = (x, y, w, h, lit) => { P.in(lit ? LIT.lamp - 6 : LIT.half, B => B.box(x, y, Z + 0.17, w, h, 0.03, lit ? 0xe8cd8d : 0x4a5a62)); const f = Z + 0.24; P.box(x, y + h / 2 + 0.1, f, w + 0.4, 0.2, 0.16, GREEN); P.box(x, y - h / 2 - 0.07, f + 0.05, w + 0.4, 0.12, 0.3, STONE); for (const s of [-1, 1]) P.box(x + s * (w / 2 + 0.07), y, f, 0.14, h, 0.12, GREEN); P.box(x, y, f - 0.02, 0.07, h, 0.06, WHITE); P.box(x, y + h * 0.12, f - 0.02, w, 0.07, 0.06, WHITE); };
    bays.forEach((x, i) => {
      for (const dx of [-2, 2]) { pane(x + dx, 8.8, 1.7, 2.5, hash(i, dx) < 0.55); pane(x + dx, 14.4, 1.7, 3.6, hash(i, dx + 9) < 0.45); if (!inHall(x)) pane(x + dx, 2.4, 1.8, 2.3, hash(i, dx + 5) < 0.4); }
      if (inHall(x) && !doorAt(x)) for (const dx of [-2, 2]) { b.g.quad([x + dx - 1, 1.05, Z], [x + dx + 1, 1.05, Z], [x + dx + 1, 3.3, Z], [x + dx - 1, 3.3, Z], 0xffffff); P.box(x + dx, 2.18, Z, 0.07, 2.25, 0.1, GREEN); P.box(x + dx, 2.6, Z, 2, 0.07, 0.1, GREEN); P.box(x + dx, 3.42, Z + 0.22, 2.5, 0.26, 0.2, STONE); P.box(x + dx, 0.98, Z + 0.24, 2.4, 0.14, 0.4, STONE); }
    });
    yield;
    // awnings over the doors, striped, and the hall's name
    const awn = (x0, x1, y, out) => { const n = Math.round((x1 - x0) / 0.6); for (let i = 0; i < n; i++) { const a = mix(x0, x1, i / n), c = mix(x0, x1, (i + 1) / n), h = i & 1 ? WHITE : GREEN; P.quad([a, y - 0.95, Z + out], [c, y - 0.95, Z + out], [c, y, Z + 0.2], [a, y, Z + 0.2], h); P.quad([c, y - 0.97, Z + out], [a, y - 0.97, Z + out], [a, y - 0.03, Z + 0.2], [c, y - 0.03, Z + 0.2], h); P.quad([a, y - 1.25, Z + out], [c, y - 1.25, Z + out], [c, y - 0.95, Z + out], [a, y - 0.95, Z + out], h); P.quad([c, y - 1.25, Z + out], [a, y - 1.25, Z + out], [a, y - 0.95, Z + out], [c, y - 0.95, Z + out], h); } for (const e of [x0 + 0.1, x1 - 0.1]) { P.rod(e, G, Z + out - 0.1, e, y - 1, Z + out - 0.1, 0.05, WHITE, 6); S.solid(e - 0.06, e + 0.06, Z + out - 0.16, Z + out - 0.04, 0, 3); } };
    for (const d of DOORS) { awn(d[0] - 0.8, d[1] + 0.8, 4.4, 3.4); for (const s of [0, 1]) { const x = d[s], w = 1.5; P.box(x + (s ? 0.1 : -0.1), 1.6, Z + 0.95, 0.06, 3, w, GREEN); b.g.quad([x + (s ? 0.06 : -0.06), 0.6, Z + 0.4], [x + (s ? 0.06 : -0.06), 0.6, Z + 1.5], [x + (s ? 0.06 : -0.06), 2.7, Z + 1.5], [x + (s ? 0.06 : -0.06), 2.7, Z + 0.4], 0xffffff); } }
    b.s.board(MID, 5.0, Z + 0.4, 6.4, 0.9, T.bet, 0); P.box(MID, 5.0, Z + 0.3, 6.7, 1.1, 0.16, DKGREEN); b.s.board(-92, 4.0, Z + 0.36, 4, 0.66, T.jock, 0);
    yield;
    // ---- a stair tower at each end: up from the back, to the gallery, to the front of the upper tier
    for (const [x0, s] of [[SX0 - 4.9, -1], [SX1 + 0.3, 1]]) {
      const x1 = x0 + 4.6, xa = s > 0 ? x0 + 2.35 : x0, xb = s > 0 ? x0 : x0 + 2.35, w = 2.25, step = 12, run = 3.6 / step;
      const flight = (xx, z0, dir, y0, y1) => { for (let i = 0; i < step; i++) { const y = mix(y0, y1, (i + 1) / step), z = z0 + dir * (i + 0.5) * run; P.box(xx + w / 2, y - 0.15, z, w, 0.3, run + 0.04, 0xaaa395); S.plat(xx, xx + w, z - run / 2, z + run / 2, y, { thick: 0.3 }); } for (const e of [xx + 0.04, xx + w - 0.04]) X.cut("iron", dir > 0 ? [e, y0 + 0.2, z0] : [e, y1 + 0.2, z0 - 3.6], dir > 0 ? [e, y1 + 0.2, z0 + 3.6] : [e, y0 + 0.2, z0], WHITE, 0.95); };
      flight(xa, 55.4, -1, G, 3.66); flight(xb, 51.8, 1, 3.66, DECK); flight(xa, 55.4, -1, DECK, UPF);
      for (const [y, z0, z1] of [[3.66, 49.1, 51.8], [DECK, 55.4, 58.6], [UPF, 49.1, 51.8]]) { P.box((x0 + x1) / 2, y - 0.15, (z0 + z1) / 2, 4.6, 0.3, z1 - z0, 0xb0a99a); S.plat(x0, x1, z0, z1, y, { thick: 0.3 }); const o = s > 0 ? x1 : x0; X.cut("iron", [o, y, z0], [o, y, z1], WHITE, 1); S.solid(o - 0.08, o + 0.08, z0, z1, y, y + 1.05); const e = z0 < 50 ? z0 : z1; X.cut("iron", [x0, y, e], [x1, y, e], WHITE, 1); S.solid(x0, x1, e - 0.08, e + 0.08, y, y + 1.05); }
      for (const [x, z] of [[x0 + 0.1, 49.2], [x1 - 0.1, 49.2], [x0 + 0.1, 58.5], [x1 - 0.1, 58.5]]) { P.box(x, 7.5, z, 0.26, 15, 0.26, GREEN); S.solid(x - 0.13, x + 0.13, z - 0.13, z + 0.13, 0, 15); } for (const y of [3.4, 7.1, 10.8, 14.6]) for (const z of [49.2, 58.5]) P.box((x0 + x1) / 2, y, z, 4.6, 0.2, 0.2, GREEN);
      S.solid(xb, xb + w, 51.8, 52, 0, 3.5); P.at((x0 + x1) / 2, 14.8, 53.9, 0, B => { for (let j = 0; j < 8; j++) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k0 = j / 8, k1 = (j + 1.04) / 8, hx = 2.9, hz = 5.3, a = 1 - k0, c = Math.max(0, 1 - k1), y0 = k0 * 3.8, y1 = k1 * 3.8, h = slateOf(j, sx * 3 + sz); if (sx) { const q = [[sx * hx * a, y0, sx * hz * a], [sx * hx * a, y0, -sx * hz * a], [sx * hx * c, y1, -sx * hz * c], [sx * hx * c, y1, sx * hz * c]]; B.quad(q[0], q[1], q[2], q[3], h); } else { const q = [[-sz * hx * a, y0, sz * hz * a], [sz * hx * a, y0, sz * hz * a], [sz * hx * c, y1, sz * hz * c], [-sz * hx * c, y1, sz * hz * c]]; B.quad(q[0], q[1], q[2], q[3], h); } } B.lathe(0, 3.6, 0, [[0.2, 0], [0.12, 0.5], [0.3, 0.8], [0.02, 1.8]], 8, BRASS); B.box(0, -0.05, 0, 5.8, 0.14, 10.6, CREAM); });
    }
    dim(b); C.lay(F, b, "rear"); yield;
  }
  const slateOf = (i, j) => { const v = hash(i * 1.7, j * 3.1); return v < 0.2 ? 0x525c62 : v < 0.45 ? 0x3d4852 : SLATE; };

  // ================================================================== the infield: the big board, a pond, beds, the judges' pagoda
  const TOTE = { x: -22, z: -36, w: 45, h: 8.44, y: 6.4 };
  // a bed in flower: rows of heads over leaves, edged
  function bed(b, cx, cz, rx, rz, hexes, y) {
    y = y || G; const rows = Math.max(3, Math.round(rz * 2 / 0.42)); 
    for (let i = 0; i < 26; i++) { const a = i / 26 * 2 * PI, c = (i + 1) / 26 * 2 * PI; b.p.bar(cx + Math.cos(a) * rx, y + 0.06, cz + Math.sin(a) * rz, cx + Math.cos(c) * rx, y + 0.06, cz + Math.sin(c) * rz, 0.16, STONE); b.f.tri([cx, y + 0.1, cz], [cx + Math.cos(c) * rx, y + 0.08, cz + Math.sin(c) * rz], [cx + Math.cos(a) * rx, y + 0.08, cz + Math.sin(a) * rz], SOIL); }
    for (let i = 0; i < rows; i++) { const v = (i + 0.5) / rows * 2 - 1, w = Math.sqrt(1 - v * v) * rx * 0.96, n = Math.max(1, Math.round(w / 1.2)); for (let j = 0; j < n; j++) { const x0 = cx - w + 2 * w * j / n, x1 = cx - w + 2 * w * (j + 1) / n, z = cz + v * rz; b.c.cut("bloom", [x0, y + 0.07, z + (hash(i, j) - 0.5) * 0.3], [x1, y + 0.07, z + (hash(j, i) - 0.5) * 0.3], hexes[(i * hexes.length / rows | 0) % hexes.length], 0.36 + hash(i, j + 4) * 0.12, [0, 1, (hash(i + j, 3) - 0.5) * 0.7]); } }
  }
  function* infield(C, F) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site, q = {}, O = C.oval;
    // ---- the board: a green house on brick piers, its canvas on the front
    const { x: tx, z: tz, w: tw, h: th, y: ty } = TOTE;
    P.box(tx, ty, tz - 0.8, tw + 1.2, th + 1.1, 1.4, GREEN); P.box(tx, ty + th / 2 + 0.75, tz - 0.7, tw + 2.2, 0.4, 2.2, WHITE); P.box(tx, ty - th / 2 - 0.62, tz - 0.6, tw + 1.6, 0.24, 1.8, WHITE); for (const s of [-1, 1]) { P.box(tx + s * (tw / 2 + 0.42), ty, tz - 0.02, 0.5, th + 0.6, 0.3, WHITE); }
    for (let i = 0; i < 7; i++) { const x = tx - tw / 2 + 2 + i * (tw - 4) / 6; P.box(x, 0.9, tz - 0.8, 1.3, 1.9, 1.3, BRICK); S.solid(x - 0.65, x + 0.65, tz - 1.45, tz - 0.15, 0, 1.9); } S.solid(tx - tw / 2 - 0.6, tx + tw / 2 + 0.6, tz - 1.5, tz - 0.1, 1.8, 11);
    { const y0 = ty + th / 2 + 0.95; b.s.board(tx, y0 + 0.95, tz - 0.2, 15, 1.75, T.name, 0); P.box(tx, y0 + 0.95, tz - 0.34, 15.6, 2, 0.2, GREEN); for (const s of [-1, 1]) { P.lathe(tx + s * 9, y0, tz - 0.6, [[0.5, 0], [0.4, 0.8], [0.6, 1], [0.3, 1.5], [0.02, 2.6]], 8, BRASS); P.sheet(6, 1, (i, j, o) => { const u = i / 6; o.x = tx + s * (7.9 + u * -0.1 + u * 13 * (1 - 0)); o.x = tx + s * (9.8 + u * 12); o.y = y0 + (j ? Math.sqrt(1 - u) * 1.5 : 0); o.z = tz - 0.34; }, s > 0 ? GREEN : GREEN); } }
    X.hedge(tx - tw / 2, tz + 1, tx + tw / 2, tz + 1, 1.1, 1.05, G); S.solid(tx - tw / 2, tx + tw / 2, tz + 0.45, tz + 1.55, 0, 1);
    for (const s of [-1, 1]) bed(b, tx + s * 10, tz + 5.5, 7.5, 2.3, s < 0 ? [0xd8262d, 0xf5f0e4, 0xd8262d] : [0xf5f0e4, 0xd8262d, 0xf5f0e4]);
    yield;
    // ---- the pond with its stone edge and a jet; swans' island of irises
    const pond = (a, m) => { const w = 1 + 0.16 * Math.sin(a * 2 + 0.6) + 0.07 * Math.sin(a * 3 + 1.9); return [-140 + Math.cos(a) * 66 * w * m, -92 + Math.sin(a) * 23 * w * m]; }; C.pond = pond;
    const N = 72; for (let i = 0; i < N; i++) { const a = pond(i / N * 2 * PI, 1), c = pond((i + 1) / N * 2 * PI, 1); P.bar(a[0], G + 0.12, a[1], c[0], G + 0.12, c[1], 0.42 + hash(i, 5) * 0.16, i % 3 ? STONE : 0xa39b8a); if (i % 2 === 0) { S.fence(a[0], a[1], pond((i + 2) / N * 2 * PI, 1)[0], pond((i + 2) / N * 2 * PI, 1)[1], 0.5, 0, 0.42); if (hash(i, 8) < 0.4) for (let k = 0; k < 4; k++) { const o = pond((i + 0.5 + hash(i, k) * 1.4) / N * 2 * PI, 0.95 + hash(k, i) * 0.03); X.cut("weed", [o[0] - 0.8, G, o[1]], [o[0] + 0.8, G, o[1] + 0.3], 0x7f9a4c, 1 + hash(i, k + 2) * 0.7); } } }
    P.lathe(-140, G, -92, [[2.4, 0], [2.2, 0.45], [0.5, 0.6], [0.35, 1.1], [0.9, 1.35], [0.8, 1.45], [0.1, 1.5]], 14, STONE);
    // hedges, beds and paths that make a garden of it
    for (const [x, z, rx, rz, h] of [[-60, -64, 9, 3.2, [0xf2c230, 0xf2c230, 0xc93a8c]], [22, -70, 9, 3.2, [0xc93a8c, 0xf5f0e4, 0xc93a8c]], [40, -104, 11, 3.6, [0xe8752a, 0xf2c230]], [-228, -60, 8, 3, [0xd8262d, 0xf5f0e4]], [-226, -118, 8, 3, [0xf2c230, 0xd8262d]]]) bed(b, x, z, rx, rz, h);
    for (const [ax, az, bx, bz] of [[-62, -132, 62, -132], [62, -132, 82, -112], [-62, -132, -76, -124], [58, -28, 90, -52], [-262, -34, -226, -34], [-262, -134, -200, -134]]) { X.hedge(ax, az, bx, bz, 1.2, 1.3, G); S.fence(ax, az, bx, bz, 1.1, 0, 1.3); }
    { const HD = -27, n = 90, a = {}, c = {}; for (let i = 0; i < n; i++) { const s0 = i / n * O.lap, s1 = (i + 1) / n * O.lap; if (i % 9 === 4 || s0 > O.lap - 85 || s1 < 45) continue; O.local(s0, HD, a); O.local(Math.min(s1, O.lap - 0.01), HD, c); X.hedge(a.x, a.z, c.x, c.z, 0.9, 0.8, G); S.fence(a.x, a.z, c.x, c.z, 0.8, 0, 0.8); } }
    // the name in the turf, clipped box and white stone, for whoever sits up high
    P.at(-22, G, -58, 0, B => { for (let k = 0; k < 2; k++) { const a0 = PI * 0.86, n = 26; for (let i = 0; i < n; i++) { const a = mix(-a0, a0, i / n) - PI / 2, c = mix(-a0, a0, (i + 1) / n) - PI / 2, r = k ? 8.2 : 5.2, e = 0.78; B.bar(Math.cos(a) * r, 0.1, -Math.sin(a) * r * e * -1, Math.cos(c) * r, 0.1, -Math.sin(c) * r * e * -1, 0.3, 0xf5f0e4); } } });
    for (let i = 0; i < 22; i++) { const a = mix(-PI * 0.86, PI * 0.86, i / 21) - PI / 2; for (let k = 0; k < 3; k++) { const r = 5.7 + k * 0.95; X.cut("bloom", [-22 + Math.cos(a - 0.08) * r, G + 0.05, -58 + Math.sin(a - 0.08) * r * 0.78], [-22 + Math.cos(a + 0.08) * r, G + 0.05, -58 + Math.sin(a + 0.08) * r * 0.78], k === 1 ? 0xf5f0e4 : 0xd8262d, 0.4); } }
    yield;
    // ---- the judges' pagoda by the post
    const px = 9, pz = -9; P.lathe(px, G, pz, [[2.6, 0], [2.6, 0.5], [2.3, 0.52]], 8, BRICK, true, PI / 8); for (const [y0, y1, r] of [[0.5, 3.1, 1.95], [3.4, 5.9, 1.7]]) { for (let i = 0; i < 8; i++) { const a = PI / 8 + i * PI / 4, c = a + PI / 4, A = [px + Math.cos(a) * r, pz + Math.sin(a) * r], B = [px + Math.cos(c) * r, pz + Math.sin(c) * r]; P.rod(A[0], y0, A[1], A[0], y1, A[1], 0.1, WHITE, 6); P.bar(A[0], y1 - 0.12, A[1], B[0], y1 - 0.12, B[1], 0.24, GREEN); if (y0 > 1) { P.quad([B[0], y0, B[1]], [A[0], y0, A[1]], [A[0], y0 + 0.95, A[1]], [B[0], y0 + 0.95, B[1]], WHITE); b.g.quad([B[0], y0 + 0.95, B[1]], [A[0], y0 + 0.95, A[1]], [A[0], y1 - 0.2, A[1]], [B[0], y1 - 0.2, B[1]], 0xffffff); } else X.cut("iron", [B[0], y0, B[1]], [A[0], y0, A[1]], GREEN, 0.95); } P.lathe(px, y1, pz, [[0, 0], [r + 0.7, 0], [r + 0.75, 0.12]], 8, CREAM, true, PI / 8); P.lathe(px, y1 + 0.1, pz, y0 > 1 ? [[r + 0.8, 0], [r * 0.7, 0.7], [0.4, 1.7], [0.1, 2.4]] : [[r + 0.8, 0], [r * 0.86, 0.36]], 8, SLATE, true, PI / 8); }
    P.lathe(px, 8.3, pz, [[0.1, 0], [0.3, 0.25], [0.1, 0.6], [0.05, 1.8], [0, 1.9]], 8, BRASS); S.solid(px - 2.2, px + 2.2, pz - 2.2, pz + 2.2, 0, 8);
    // ---- the patrol towers, where the stewards' cameras watch the bends
    for (const [s, d] of [[O.s1 + O.T / 2, -7], [O.s3 + O.T / 2, -7], [O.s2 + 150, -6]]) { O.local(s, d, q); const H = 11; for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.bar(q.x + sx * 1.5, G, q.z + sz * 1.5, q.x + sx * 0.95, H, q.z + sz * 0.95, 0.16, WHITE); for (let k = 0; k < 4; k++) { const y0 = k * H / 4, y1 = (k + 1) * H / 4, r0 = mix(1.5, 0.95, k / 4), r1 = mix(1.5, 0.95, (k + 1) / 4); for (let e = 0; e < 4; e++) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], A = c[e], B = c[(e + 1) % 4]; P.bar(q.x + A[0] * r0, y0, q.z + A[1] * r0, q.x + B[0] * r1, y1, q.z + B[1] * r1, 0.07, WHITE); P.bar(q.x + A[0] * r1, y1, q.z + A[1] * r1, q.x + B[0] * r1, y1, q.z + B[1] * r1, 0.08, WHITE); } } P.box(q.x, H + 0.1, q.z, 3, 0.2, 3, OAK); for (let e = 0; e < 4; e++) P.at(q.x, H + 0.2, q.z, e * PI / 2, B => { B.box(0, 0.5, 1.45, 3, 1, 0.08, GREEN); B.bar(1.42, 1, 1.42, 1.42, 2.5, 1.42, 0.1, WHITE); }); P.lathe(q.x, H + 2.7, q.z, [[2.6, 0], [1.2, 0.6], [0.1, 1.2]], 4, SLATE, true, PI / 4); P.box(q.x, H + 1.5, q.z, 0.5, 0.4, 0.8, 0x23282b); S.solid(q.x - 1.5, q.x + 1.5, q.z - 1.5, q.z + 1.5, 0, H); }
    // flags along the front, hedged feet
    for (let i = 0; i < 7; i++) { const x = -92 + i * 23.4 + (i > 3 ? 14 : 0), z = -8, h = [0xb8272d, 0xf1ece0, 0x24452f, 0xd9b03c][i % 4]; P.rod(x, G, z, x, 9.5, z, 0.07, 0xe8e4da, 8, 0.04); P.lathe(x, 9.5, z, [[0.1, 0], [0.13, 0.1], [0, 0.24]], 8, BRASS); for (const r of [0, 1]) P.sheet(8, 3, (a, j, o) => { const u = r ? 1 - a / 8 : a / 8, v = j / 3; o.x = x + 0.05 + u * 2.3; o.y = 7.9 + v * 1.45 - u * 0.2; o.z = z + Math.sin(u * 5.2 + i) * 0.2 * u; }, h); S.solid(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 0, 9); }
    for (const [x, z, h] of [[-250, -50, 9], [-256, -84, 10], [-250, -118, 9], [-190, -130, 8], [-150, -136, 9], [60, -52, 9], [92, -84, 11], [78, -96, 9], [30, -124, 9], [-20, -126, 8], [-96, -130, 9]]) C.trees.push([x, z, h]);
    dim(b); C.lay(F, b, "infield"); yield;
    // the water, and the board's picture
    const w = new Bagged(); w.fan(pond, N); C.water = new THREE.MeshPhongMaterial({ color: 0x24424a, specular: 0x8fa6b0, shininess: 90, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); const m = new THREE.Mesh(w.geo(), C.water); m.name = "course-horse-pond"; m.userData.dynamic = true; F.add(m);
    C.board = new K.Board(PHONE ? 1024 : 2048, PHONE ? 192 : 384, C.U, "course-tote"); const g2 = new THREE.PlaneGeometry(tw, th); const bm = new THREE.Mesh(g2, C.board.m); bm.position.set(tx, ty, tz); bm.name = "course-tote"; bm.userData.dynamic = true; F.add(bm); C.boardMesh = bm; bm.updateMatrixWorld(true); m.updateMatrixWorld(true);
    tote(C, null); yield;
  }
  // a flat sheet of water inside an outline
  function Bagged() { this.P = []; }
  Bagged.prototype.fan = function (f, n) { for (let i = 0; i < n; i++) { const a = f(i / n * 2 * PI, 1), b = f((i + 1) / n * 2 * PI, 1); this.P.push(-140, G + 0.1, -92, b[0], G + 0.1, b[1], a[0], G + 0.1, a[1]); } };
  Bagged.prototype.geo = function () { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.P, 3)); g.computeVertexNormals(); return g; };

  // ================================================================== paddock, winner's circle, barns, yard, gate
  const PAD = { x: -30, z: 100, rx: 23, rz: 9.5 }, SHED = { x0: -51, z0: 117.4, z1: 121.6, w: 4.2 }, WIN = { x: 80, z: 36.5 };
  const plank = (C, b, ax, az, bx, bz, hex, h, rails2) => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.6)); h = h || 1.25; for (let i = 0; i <= n; i++) { const x = mix(ax, bx, i / n), z = mix(az, bz, i / n); b.p.box(x, h / 2, z, 0.12, h + 0.06, 0.12, hex, 0, 0, 0, true); } for (let k = 1; k <= (rails2 || 3); k++) b.p.bar(ax, h * k / (rails2 || 3) - 0.06, az, bx, h * k / (rails2 || 3) - 0.06, bz, 0.09, hex); C.site.fence(ax, az, bx, bz, 0.14, 0, h); };
  function* paddock(C, F) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site, E = (a, r) => [PAD.x + Math.cos(a) * (PAD.rx + r), PAD.z + Math.sin(a) * (PAD.rz + r)], n = 48;
    b.r.sheet(58, 5, (i, j, o) => { o.x = mix(SX0, SX1 + 6, i / 58); o.y = G + 0.022; o.z = mix(84, 75.2, j / 5); o.hex = lerpHex(0x94604e, 0xab8f7c, clamp((j > 0 && j < 5 ? 0.45 : 0.1) + (hash(i, j + 3) - 0.5) * 0.5, 0, 1)); });
    // the ring: a rubber path round a lawn
    for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, c = (i + 1) / n * 2 * PI, worn = (k, r) => lerpHex(RUBBER, 0xa38f7c, clamp([0.08, 0.5, 0.78, 0.5, 0.08][r] + (hash(k % n, r) - 0.5) * 0.3, 0, 1)); b.r.sheet(1, 4, (u, r, o) => { const e = E(u ? c : a, -4 + r), q = u ? i + 1 : i; o.x = e[0]; o.y = G + 0.03; o.z = e[1]; o.hex = worn(q, r); }); if (i % 2 === 0) { const e = E((i + 2) / n * 2 * PI, 0.5), d = E(a, 0.5); if (!(Math.sin(a) > 0.8 && Math.abs(Math.cos(a)) < 0.5) && !(a > 5.95 || a < 0.2)) { for (const y of [0.55, 1.1]) P.rod(d[0], y, d[1], e[0], y, e[1], y > 1 ? 0.05 : 0.03, WHITE, 6); P.rod(d[0], 0, d[1], d[0], 1.1, d[1], 0.05, WHITE, 6); S.fence(d[0], d[1], e[0], e[1], 0.14, 0, 1.1); } const u = E(a, -4.4), v = E((i + 2) / n * 2 * PI, -4.4); X.hedge(u[0], u[1], v[0], v[1], 0.5, 0.55, G); } }
    bed(b, PAD.x, PAD.z, 6, 2, [0xd8262d, 0xf5f0e4, 0xd8262d]);
    // a bronze horse on a stone block, in the middle of the ring
    P.box(PAD.x, 0.75, PAD.z, 3.2, 1.4, 1.5, STONE); P.box(PAD.x, 1.5, PAD.z, 3.5, 0.14, 1.8, 0xcfc8b8); S.solid(PAD.x - 1.7, PAD.x + 1.7, PAD.z - 0.9, PAD.z + 0.9, 0, 1.6);
    yield;
    // the saddling stalls: ten, open to the ring, each with its number and its colour
    const sx1 = SHED.x0 + STALLS * SHED.w, zb = SHED.z1, zf = SHED.z0; b.r.sheet(42, 7, (i, j, o) => { o.x = mix(SHED.x0 - 1, sx1 + 1, i / 42); o.z = mix(zb + 0.4, zf - 6, j / 7); o.y = G + 0.024; o.hex = lerpHex(RUBBER, 0xa38f7c, clamp((j > 3 && j < 7 ? 0.5 : 0.12) + (hash(i, j + 11) - 0.5) * 0.4, 0, 1)); }); P.box((SHED.x0 + sx1) / 2, 1.8, zb, sx1 - SHED.x0, 3.6, 0.18, WHITE); S.solid(SHED.x0, sx1, zb - 0.1, zb + 0.1, 0, 3.5); P.box((SHED.x0 + sx1) / 2, 0.62, zb - 0.12, sx1 - SHED.x0, 1.24, 0.06, 0x7d4030);
    for (let i = 0; i <= STALLS; i++) { const x = SHED.x0 + i * SHED.w; P.box(x, 1.05, (zf + zb) / 2, 0.14, 2.1, zb - zf, i % 10 ? CREAM : WHITE); P.box(x, 2.14, (zf + zb) / 2, 0.2, 0.09, zb - zf + 0.1, GREEN); P.box(x, 1.75, zf, 0.22, 3.5, 0.22, GREEN); S.solid(x - 0.1, x + 0.1, zf - 0.1, zb, 0, 3.4);
      if (i < STALLS) { b.s.board(x + SHED.w / 2, 3.06, zf - 0.14, 0.72, 0.72, T.stall[i], PI); P.box(x + SHED.w / 2, 3.06, zf - 0.06, 0.84, 0.84, 0.1, GREEN); P.rod(x + 0.6, 1.5, zb - 0.16, x + 1.1, 1.5, zb - 0.16, 0.03, BRASS, 6); P.lathe(x + SHED.w - 0.6, G, zb - 0.6, [[0.17, 0], [0.22, 0.34], [0.19, 0.34], [0.15, 0.05]], 10, i & 1 ? 0x2b5fa8 : 0xb8272d); } }
    P.box((SHED.x0 + sx1) / 2, 3.4, zf, sx1 - SHED.x0 + 0.4, 0.3, 0.26, WHITE); { const y0 = 3.5, y1 = 5.4, zm = (zf + zb) / 2, xa = SHED.x0 - 0.8, xb = sx1 + 0.8, za = zf - 1.4, zc = zb + 0.7, m = 10; for (let j = 0; j < m; j++) for (const [z, d] of [[za, 1], [zc, -1]]) { const k0 = j / m, k1 = Math.min(1, (j + 1.05) / m), p = mix(z, zm, k0), q = mix(z, zm, k1), a = mix(y0, y1, k0) + 0.05, c = mix(y0, y1, k1); for (let i = 0; i < 9; i++) { const u = mix(xa, xb, i / 9), v = mix(xa, xb, (i + 1) / 9); d > 0 ? P.quad([v, a, p], [u, a, p], [u, c, q], [v, c, q], slateOf(i, j)) : P.quad([u, a, p], [v, a, p], [v, c, q], [u, c, q], slateOf(i + 9, j)); } } for (const x of [xa + 0.5, xb - 0.5]) { const t = [[x, y0, za + 0.6], [x, y0, zc - 0.5], [x, y1 - 0.1, zm]]; P.tri(t[0], t[1], t[2], WHITE); P.tri(t[1], t[0], t[2], WHITE); } P.in(LIT.dim, B => { B.quad([xa, y0 - 0.02, za], [xb, y0 - 0.02, za], [xb, y1 - 0.12, zm], [xa, y1 - 0.12, zm], CREAM); B.quad([xa, y1 - 0.12, zm], [xb, y1 - 0.12, zm], [xb, y0 - 0.02, zc], [xa, y0 - 0.02, zc], CREAM); }); X.cut("valance", [xb, y0 - 0.55, za + 0.02], [xa, y0 - 0.55, za + 0.02], WHITE); b.s.board((xa + xb) / 2, 4.35, za - 0.02, 5, 0.74, T.pad, PI); P.box((xa + xb) / 2, 4.35, za + 0.1, 5.3, 0.92, 0.16, GREEN); }
    for (const [x, z] of LAMPS) { P.rod(x, 0, z, x, 3.3, z, 0.07, IRON, 8, 0.05); P.lathe(x, 0, z, [[0.2, 0], [0.18, 0.3], [0.07, 0.5]], 8, IRON); P.lathe(x, 3.7, z, [[0.3, 0], [0.05, 0.3]], 6, IRON); P.in(LIT.lamp, B => B.lathe(x, 3.3, z, [[0.12, 0], [0.24, 0.12], [0.24, 0.36], [0.1, 0.42]], 8, 0xffe9bd)); S.solid(x - 0.12, x + 0.12, z - 0.12, z + 0.12, 0, 3.4); C.lamps.push({ x, z, y: 3.6 }); }
    for (const [x, z, h] of [[-62, 90, 10], [-64, 108, 11], [2, 110, 10], [4, 90, 9], [-104, 92, 10], [-88, 112, 9], [24, 100, 11], [30, 118, 9]]) C.trees.push([x, z, h]);
    for (let i = 0; i < 6; i++) { const x = -56 + i * 10.5, z = 86.2; P.box(x, 0.46, z, 1.8, 0.06, 0.5, OAK); P.box(x, 0.8, z + 0.24, 1.8, 0.36, 0.05, OAK, 0, 0.16); for (const s of [-0.75, 0.75]) P.box(x + s, 0.23, z, 0.07, 0.46, 0.46, IRON); S.solid(x - 0.9, x + 0.9, z - 0.25, z + 0.28, 0, 0.5); }
    // people who came to look the horses over
    for (let i = 0; i < 34; i++) { const a = PI + 0.25 + i / 34 * (PI - 0.5), e = E(a, 1.3 + hash(i, 3) * 1.2); C.standing.push([e[0], G, e[1], PAD.x - e[0], PAD.z - e[1]]); }
    yield;
    // ---- the winner's circle: a clipped horseshoe round a brick floor, a wall of roses, the board to be photographed before
    const { x: wx, z: wz } = WIN; b.r.sheet(36, 3, (i, j, o) => { const a = i / 36 * 2 * PI, r = 7.4 * j / 3; o.x = wx + Math.cos(a) * r; o.y = G + 0.04; o.z = wz + Math.sin(a) * r; o.hex = lerpHex(RUBBER, 0xa38f7c, clamp((j < 2 ? 0.6 : 0.2) + (hash(i % 36, j) - 0.5) * 0.3, 0, 1)); });
    // whoever has a share in the winner, and the man with the camera
    for (const [x, z, fx, fz, t] of [[-2.9, 2.3, 1, -0.8, "talk"], [-2.1, 2.9, 0.7, -1], [-3.6, 1.3, 1, -0.4, "talk"], [2.6, 2.7, -0.7, -1], [3.3, 2, -1, -0.6], [0.6, 5.2, 0, -1], [-1, 5.6, 0.2, -1]]) C.standing.push([wx + x, G + 0.04, wz + z, fx, fz].concat(t || []));
    const shoe = k => { const a = PI * 0.5 + mix(-PI * 0.82, PI * 0.82, k); return [Math.cos(a), Math.sin(a)]; }; for (let i = 0; i < 26; i++) { const p = shoe(i / 26), q = shoe((i + 1) / 26); X.hedge(wx + p[0] * 8.1, wz + p[1] * 8.1, wx + q[0] * 8.1, wz + q[1] * 8.1, 0.9, 0.95, G); S.fence(wx + p[0] * 8.1, wz + p[1] * 8.1, wx + q[0] * 8.1, wz + q[1] * 8.1, 0.8, 0, 0.9); for (let k = 0; k < 6; k++) { const r = 6.2 + k * 0.26, e = (hash(i, k) - 0.5) * 0.12; X.cut("bloom", [wx + p[0] * (r + e), G + 0.03, wz + p[1] * (r + e)], [wx + q[0] * (r - e), G + 0.03, wz + q[1] * (r - e)], k === 2 || k === 3 ? 0xf5f0e4 : 0xc81e28, 0.32 + k * 0.04); } if (i % 5 === 2) for (const r of [6.35]) P.lathe(wx + p[0] * r, G, wz + p[1] * r, [[0.09, 0], [0.09, 0.06], [0, 0.07]], 6, BRASS); }
    P.box(wx, 1.75, wz + 9.6, 8.6, 2.5, 0.24, GREEN); b.s.board(wx, 1.8, wz + 9.45, 8, 1.8, T.win, PI); P.box(wx, 3.1, wz + 9.6, 9, 0.2, 0.5, WHITE); for (const s of [-1, 1]) { P.box(wx + s * 4.6, 1.7, wz + 9.6, 0.6, 3.4, 0.6, BRICK); P.box(wx + s * 4.6, 3.5, wz + 9.6, 0.8, 0.2, 0.8, STONE); P.lathe(wx + s * 4.6, 3.6, wz + 9.6, [[0.2, 0], [0.42, 0.3], [0.36, 0.62], [0.1, 0.8]], 10, HEDGE); } S.solid(wx - 5, wx + 5, wz + 9.3, wz + 9.9, 0, 3.4);
    b.f.flat(PATH[1], wx - 6, 33.6, 39.4, G + 0.036, 0x7a5a3e);
    dim(b); C.lay(F, b, "paddock"); yield;
  }

  // three shed rows, their stalls back to back under one roof, a covered walk down each side
  const BARNS = [[-262, 66], [-262, 98], [-262, 130]], BL = 60, SP = 3.75, SN = 16;
  function* barns(C, F) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site;
    b.f.flat(-300, -178, 40, 158, G + 0.012, 0x9a7d59); b.f.flat(-186, -180, W + 0.5, 42, G + 0.02, 0x8a6a48); b.f.flat(-178, 40, 129, 135, G + 0.02, 0x4a4b4a);
    for (const [k, [cx, cz]] of BARNS.entries()) {
      const x0 = cx - BL / 2, x1 = cx + BL / 2, holes = Array.from({ length: SN }, (_, i) => { const x = x0 + (i + 0.5) * SP; return [x - 0.65, x + 0.65, 1.2, 2.45]; });
      for (const s of [-1, 1]) {
        P.wall("x", x0, x1, cz + s * 3.6, 0.16, 0, 3, WHITE, holes, S); P.box(cx, 0.35, cz + s * 3.7, BL, 0.7, 0.06, GREEN);
        for (let i = 0; i < SN; i++) { const x = x0 + (i + 0.5) * SP, z = cz + s * 3.72; P.box(x, 0.66, z, 1.36, 1.16, 0.08, GREEN); for (const d of [-1, 1]) P.box(x, 0.66, z + s * 0.05, 1.5, 0.1, 0.03, WHITE, 0, 0, d * 0.7); for (const e of [-0.72, 0.72]) P.box(x + e, 1.25, z, 0.12, 2.5, 0.12, GREEN); P.box(x, 2.5, z, 1.56, 0.12, 0.12, GREEN); P.at(x + 1.05, 1.85, z + s * 0.05, s > 0 ? 0 : PI, B => B.box(0, 0, 0, 1.1, 1.2, 0.05, GREEN)); }
        for (let i = 0; i <= 12; i++) { const x = x0 + i * 5; P.box(x, 1.35, cz + s * 6.6, 0.16, 2.7, 0.16, WHITE); S.solid(x - 0.1, x + 0.1, cz + s * 6.6 - 0.1, cz + s * 6.6 + 0.1, 0, 2.7); if (i < 12 && i % 4 !== 1) { P.box(x + 2.5, 1.05, cz + s * 6.6, 5, 0.12, 0.05, WHITE); S.solid(x, x + 5, cz + s * 6.6 - 0.06, cz + s * 6.6 + 0.06, 0.9, 1.15); } } P.box(cx, 2.72, cz + s * 6.6, BL + 0.4, 0.2, 0.18, WHITE);
      }
      // the inside: the wall between the rows, the partitions, straw
      P.in(LIT.dim, B => { B.box(cx, 1.5, cz, BL, 3, 0.12, 0xb59a72); for (let i = 1; i < SN; i++) B.box(x0 + i * SP, 1.2, cz, 0.12, 2.4, 7.1, 0xa98c62); B.flat(x0, x1, cz - 3.5, cz + 3.5, G + 0.04, 0xcdb06a); }); S.plat(x0, x1, cz - 3.5, cz + 3.5, G + 0.04, { thick: 0.04 }); S.solid(x0, x1, cz - 0.1, cz + 0.1, 0, 3);
      for (const x of [x0, x1]) { P.box(x, 1.5, cz, 0.16, 3, 7.2, WHITE); S.solid(x - 0.1, x + 0.1, cz - 3.6, cz + 3.6, 0, 3); const e = x + (x > cx ? 0.09 : -0.09), t = [[e, 2.7, cz - 6.9], [e, 2.7, cz + 6.9], [e, 5.7, cz]]; x > cx ? P.tri(t[1], t[0], t[2], WHITE) : P.tri(t[0], t[1], t[2], WHITE); b.s.board(e + (x > cx ? 0.04 : -0.04), 3.7, cz, 2.6, 0.86, T.barn[k], x > cx ? PI / 2 : -PI / 2); }
      const m = 12; for (let j = 0; j < m; j++) for (const s of [-1, 1]) { const k0 = j / m, k1 = Math.min(1, (j + 1.05) / m), z = q => cz + s * mix(7.3, 0, q), y = q => mix(2.62, 5.9, q); for (let i = 0; i < 8; i++) { const u = mix(x0 - 0.7, x1 + 0.7, i / 8), v = mix(x0 - 0.7, x1 + 0.7, (i + 1) / 8), q = [[u, y(k0) + 0.05, z(k0)], [v, y(k0) + 0.05, z(k0)], [v, y(k1), z(k1)], [u, y(k1), z(k1)]], h = [0x35543f, 0x2f4c39, 0x3b5a45][(hash(i, j) * 3) | 0]; s > 0 ? P.quad(q[0], q[1], q[2], q[3], h) : P.quad(q[1], q[0], q[3], q[2], h); } } P.in(LIT.dim, B => { B.quad([x0 - 0.7, 2.56, cz - 7.3], [x1 + 0.7, 2.56, cz - 7.3], [x1 + 0.7, 5.8, cz], [x0 - 0.7, 5.8, cz], CREAM); B.quad([x0 - 0.7, 5.8, cz], [x1 + 0.7, 5.8, cz], [x1 + 0.7, 2.56, cz + 7.3], [x0 - 0.7, 2.56, cz + 7.3], CREAM); });
      for (const x of [cx - 18, cx, cx + 18]) { P.box(x, 6.3, cz, 1.7, 1.3, 1.7, WHITE); P.lathe(x, 6.95, cz, [[1.5, 0], [0.8, 0.5], [0.05, 1.1]], 4, GREEN, true, PI / 4); P.rod(x, 8, cz, x, 9, cz, 0.03, IRON, 5); }
      for (let i = 0; i < 4; i++) P.in(LIT.lamp, B => { for (const s of [-1, 1]) B.lathe(x0 + 7.5 + i * 15, 2.2, cz + s * 5, [[0, 0], [0.16, 0.03], [0.16, 0.14], [0.04, 0.24]], 8, 0xffe2ac); });
      if (k === 0) for (let i = 0; i < SN; i++) C.stalls.push([x0 + (i + 0.5) * SP, cz + 2.3, PI / 2]);
      yield;
    }
    // the yard: a muck bin, bales, the walker, a wash rack
    for (const [x, z, n] of [[-222, 82, 14], [-226, 114, 10]]) for (let i = 0; i < n; i++) { const r = i % 5, l = Math.floor(i / 5); P.box(x + r * 1.05 - l * 0.2, 0.26 + l * 0.5, z + hash(i, 2) * 0.2, 1, 0.48, 0.5, hash(i, 1) < 0.5 ? 0xc9a85a : 0xbd9a4c); } S.solid(-222.6, -217, 81.6, 82.5, 0, 1.4); S.solid(-226.6, -221, 113.6, 114.5, 0, 1);
    P.at(-200, 0, 72, 0, B => { B.rod(0, 0, 0, 0, 2.7, 0, 0.16, 0x7d8488, 10); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.4; B.rod(0, 2.6, 0, Math.cos(a) * 5, 2.35, Math.sin(a) * 5, 0.05, 0x7d8488, 6); B.rod(Math.cos(a) * 5, 2.35, Math.sin(a) * 5, Math.cos(a) * 5, 1.6, Math.sin(a) * 5, 0.02, 0x3a2d20, 5); } }); S.solid(-200.2, -199.8, 71.8, 72.2, 0, 2.7); { let was = null; for (let i = 0; i <= 26; i++) { const a = i / 26 * 2 * PI, p = [-200 + Math.cos(a) * 7.4, 72 + Math.sin(a) * 7.4]; if (was && i !== 7) plank(C, b, was[0], was[1], p[0], p[1], WHITE, 1.15, 2); was = p; } }
    for (const [x, z, h] of [[-308, 56, 10], [-312, 90, 12], [-310, 120, 10], [-306, 148, 11], [-240, 150, 9], [-190, 100, 10], [-186, 122, 9], [-340, 70, 11], [-352, 104, 12], [-344, 140, 10]]) C.trees.push([x, z, h]);
    dim(b); C.lay(F, b, "barns"); yield;
  }

  const DRIVE = 84;                                                   // the avenue from the road, along x = 84
  function* yard(C, F) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site, A = 0x4a4b4a, [RX0, RX1, RZ0, RZ1] = RECT;
    // the avenue, the drive across behind the paddock, the car park and its bays
    b.f.flat(DRIVE - 5, DRIVE + 5, 84, RZ1, G + 0.02, A); b.f.flat(40, DRIVE - 5, 129, 135, G + 0.02, A); b.f.flat(54, DRIVE + 5, 84, 92, G + 0.022, A); b.f.flat(-150, 44, 135, 184, G + 0.02, 0x525352); for (let i = 0; i < 12; i++) b.f.box(DRIVE, G + 0.026, 96 + i * 8, 0.14, 0.004, 3, 0xe6dfc8, 0, 0, 0, true);
    const rows = [[139, -1], [151.4, 1], [156.8, -1], [169.2, 1], [174.6, -1]], st = []; for (const [z, d] of rows) for (let i = 0; i <= 70; i++) { const x = -146 + i * 2.6; if (Math.abs(x + 60) < 5) continue; b.f.box(x, G + 0.026, z, 0.1, 0.004, 5, 0xe9e4d6, 0, 0, 0, true); if (i < 70 && Math.abs(x + 1.3 + 60) > 6) { const w = S.w(x + 1.3, z); st.push({ x: w[0], z: w[1], h: S.yaw(0, d) }); } }
    const d0 = S.w(60, 132); CBZ.carParks?.register({ id: "course:horse:" + (CBZ.FRONTIER ? "f" : "g"), stalls: st, door: { x: d0[0], z: d0[1] } });
    for (let i = 0; i < 6; i++) for (const z of [145.3, 163]) { const x = -130 + i * 32; P.rod(x, 0, z, x, 7.6, z, 0.1, IRON, 8, 0.07); for (const s of [-1, 1]) { P.bar(x, 7.5, z, x + s * 1.5, 7.7, z, 0.08, IRON); P.box(x + s * 1.6, 7.66, z, 0.8, 0.14, 0.34, IRON); P.in(LIT.lamp, B => B.box(x + s * 1.6, 7.57, z, 0.66, 0.05, 0.26, 0xffefcc)); } S.solid(x - 0.15, x + 0.15, z - 0.15, z + 0.15, 0, 7); C.lamps.push({ x, z, y: 7.5 }); }
    yield;
    // ---- the gate on the road: brick piers, an iron arch, the name
    for (const s of [-1, 1]) { const x = DRIVE + s * 7; P.box(x, 2.7, 184, 1.7, 5.4, 1.7, BRICK); P.box(x, 5.55, 184, 2.2, 0.36, 2.2, STONE); P.box(x, 0.3, 184, 2, 0.6, 2, STONE); P.lathe(x, 5.7, 184, [[0.3, 0], [0.5, 0.2], [0.72, 0.8], [0.5, 1.3], [0.1, 1.6]], 12, STONE); S.solid(x - 0.9, x + 0.9, 183.1, 184.9, 0, 6); C.lamps.push({ x: x + s * 1.5, z: 186, y: 4.4 });
      for (let i = 0; i < 4; i++) { const x2 = DRIVE + s * (8.4 + i * 4.4); P.box(x2 + s * 2, 0.55, 184, 4.2, 1.1, 0.5, BRICK); P.box(x2 + s * 2, 1.16, 184, 4.3, 0.14, 0.7, STONE); X.cut("iron", s > 0 ? [x2, 1.2, 184] : [x2 - 4.2, 1.2, 184], s > 0 ? [x2 + 4.2, 1.2, 184] : [x2, 1.2, 184], IRON, 1.3); } S.solid(DRIVE + Math.min(s * 8, s * 26), DRIVE + Math.max(s * 8, s * 26), 183.7, 184.3, 0, 2.4); bed(b, DRIVE + s * 17, 187, 6, 1.4, [0xd8262d, 0xf5f0e4]); }
    for (let i = 0; i < 16; i++) { const f = k => { const a = PI * k / 16; return [DRIVE - Math.cos(a) * 7, 5.9 + Math.sin(a) * 2.9]; }, p = f(i), q = f(i + 1); P.bar(p[0], p[1], 184, q[0], q[1], 184, 0.2, IRON); P.bar(p[0], p[1] + 0.8, 184, q[0], q[1] + 0.8, 184, 0.12, IRON); P.bar(p[0], p[1], 184, p[0], p[1] + 0.8, 184, 0.07, IRON); } for (const s of [1, -1]) b.s.board(DRIVE, 6.75, 184 + s * 0.17, 9.4, 1.98, T.gate, s > 0 ? 0 : PI); P.box(DRIVE, 6.75, 184, 9.7, 2.24, 0.24, DKGREEN);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) C.trees.push([DRIVE + s * 8.4, 96 + i * 10, 8.5 + hash(i, s) * 2]);
    yield;
    // ---- white plank fence round the whole ground, open at the gate; a hedge toward the road
    const run = (ax, az, bx, bz) => plank(C, b, ax, az, bx, bz, 0xe9e4d8, 1.4, 4), e = 2.5; run(RX0 + e, RZ1 - 6, DRIVE - 26.5, RZ1 - 6); run(DRIVE + 26.5, RZ1 - 6, RX1 - e, RZ1 - 6); yield; run(RX0 + e, RZ0 + e, RX0 + e, RZ1 - 6); run(RX1 - e, RZ0 + e, RX1 - e, RZ1 - 6); run(RX0 + e, RZ0 + e, RX1 - e, RZ0 + e); yield;
    for (const [a, c] of [[-150, 46]]) X.hedge(a, 186, c, 186, 1, 1.2, G);
    for (let i = 0; i < 22; i++) C.trees.push([-384 + i * 21.4 + hash(i, 1) * 6, -196.6, 8 + hash(i, 2) * 4]); for (let i = 0; i < 12; i++) C.trees.push([-384 + hash(i, 3) * 3, -170 + i * 26, 9 + hash(i, 4) * 3]); for (let i = 0; i < 9; i++) C.trees.push([250 - hash(i, 5) * 8, -150 + i * 34, 8 + hash(i, 6) * 4]); for (let i = 0; i < 7; i++) C.trees.push([120 + i * 14, 150 + hash(i, 7) * 26, 8 + hash(i, 8) * 3]);
    // the rail's people: shoulder to shoulder in clumps, most of them before the post, a second row where the clump is a thick one
    const open = x => x > -168 && x < 50 && !(x > PATH[0] - 2 && x < PATH[1] + 2); let at = -168;
    for (let i = 0; at < 50; i++) { const near = Math.exp(-Math.pow((at + 6) / 52, 2)), n = 2 + Math.floor(hash(i, 31) * (2 + near * 7)); for (let k = 0; k < n; k++) { const x = at + k * (0.6 + hash(i, k) * 0.16); if (!open(x)) continue; C.standing.push([x, G + 0.02, W + 1.62 + hash(k, i) * 0.16, (hash(i, k + 5) - 0.5) * 0.7, -1]); if (n > 4 && hash(k, i + 40) < 0.7) C.standing.push([x + 0.3, G + 0.02, W + 2.35 + hash(k, i + 9) * 0.35, (hash(i, k + 6) - 0.5) * 0.5, -1]); } at += n * 0.66 + 0.9 + hash(i, 33) * (3 + (1 - near) * 16); }
    // and knots of friends further back
    for (let i = 0; i < 26; i++) { const x = (hash(i, 36) + hash(i, 37) - 1) * 96 - 14, z = 27.4 + hash(i, 38) * 7; if (open(x) && !BARS.some(q => Math.abs(q - x) < 6.5 && z > 30) && !SEATS.some(q => Math.abs(q[0] - x) < 2 && Math.abs(q[1] - z) < 1.6)) knot(C, x, z, 0.62 + hash(i, 39) * 0.2, 2 + (i % 4), i); }
    dim(b); C.lay(F, b, "yard"); yield;
  }

  // ================================================================== the starting gate
  /* Ten padded stalls on wheels, its doors in one draw. In its own frame +x is the way they break and +z is outward from the
     inside rail; a stall is 3 m long and stands behind x 0. */
  const GD0 = 1.7, GS = 1.5;                                          // the first partition's distance from the rail; how far behind the doors a horse stands
  function* startGate(C, F) {
    const b = C.bags(), P = b.p, S = b.s, PAD2 = 0x1d5b38, STEEL = 0xe6e8e6, z1 = GD0 + STALLS * LANE;
    for (let i = 0; i <= STALLS; i++) { const z = GD0 + i * LANE; for (const x of [-0.08, -1.55, -3]) P.box(x, 1.42, z, 0.11, 2.6, 0.11, STEEL); P.box(-1.55, 1.12, z, 2.86, 1.06, 0.17, PAD2); P.box(-1.55, 1.12, z, 2.7, 0.06, 0.2, 0x154428); P.box(-1.55, 0.5, z, 2.9, 0.07, 0.07, STEEL); P.box(0.02, 1.5, z, 0.18, 1.7, 0.24, 0xf4f4ee); P.box(-1.55, 0.36, z, 2.9, 0.05, 0.36, 0x9da3a4); P.box(-3.02, 1.35, z, 0.16, 1.5, 0.22, PAD2); }
    for (const [x, y] of [[-0.08, 2.72], [-0.08, 3.3], [-3, 2.72], [-3, 3.1]]) P.box(x, y, (GD0 + z1) / 2, 0.14, 0.14, z1 - GD0 + 0.5, STEEL); for (let i = 0; i <= STALLS * 2; i++) { const z = GD0 + i * LANE / 2; P.bar(-0.08, i & 1 ? 2.72 : 3.3, z, -0.08, i & 1 ? 3.3 : 2.72, Math.min(z1, z + LANE / 2), 0.06, STEEL); } for (let i = 0; i <= STALLS; i += 2) P.box(-1.55, 2.72, GD0 + i * LANE, 3, 0.12, 0.12, STEEL); P.box(-1.5, 3.05, GD0 + STALLS * LANE / 2, 0.8, 0.5, 1.1, 0xc9c02a); P.rod(-1.5, 3.3, GD0 + STALLS * LANE / 2, -1.5, 3.62, GD0 + STALLS * LANE / 2, 0.09, 0xd86a1c, 8);
    for (let i = 0; i < STALLS; i++) { const z = GD0 + (i + 0.5) * LANE; S.board(0.02, 3.01, z, 0.5, 0.5, T.stall[i], PI / 2); S.board(-3.1, 2.92, z, 0.44, 0.44, T.stall[i], -PI / 2); for (const s of [-1, 1]) P.at(-3, 0, z + s * LANE / 2, s * 1.35 + (s > 0 ? PI : 0) * 0, B => B.box(0, 1.25, -s * 0.3, 0.07, 1.25, 0.56, PAD2)); }
    for (const z of [GD0 - 0.75, z1 + 0.75]) { for (const x of [-0.6, -2.5]) { P.wheel(x, 0.52, z, 0.52, 0.27, 0xd8d8d2); } P.box(-1.55, 0.72, z - Math.sign(z - 5) * 0.32, 2.9, 0.16, 0.14, STEEL); P.box(-1.55, 1.4, z - Math.sign(z - 5) * 0.32, 2.9, 0.1, 0.1, STEEL); } P.bar(-1.6, 0.6, z1 + 0.6, -1.6, 0.5, z1 + 3.4, 0.14, STEEL); P.bar(-0.6, 0.6, z1 + 0.6, -1.6, 0.5, z1 + 2.6, 0.1, STEEL); P.bar(-2.6, 0.6, z1 + 0.6, -1.6, 0.5, z1 + 2.6, 0.1, STEEL); P.rod(-1.6, 0.05, z1 + 3.2, -1.6, 0.7, z1 + 3.2, 0.06, STEEL, 6);
    const grp = new THREE.Group(); grp.name = "course-gate"; grp.userData.dynamic = true; F.add(grp); C.lay(grp, b, "gate"); C.gateG = grp;
    const D = new K.Bag(); D.box(0, -0.4, 0.31, 0.09, 0.6, 0.6, PAD2); D.box(0.05, -0.4, 0.31, 0.03, 0.26, 0.5, 0xf4f4ee); for (const y of [-0.72, -0.06, 0.72]) D.box(0, y, 0.31, 0.06, 0.07, 0.6, STEEL); for (let k = 0; k < 6; k++) D.box(0, 0.33, 0.03 + k * 0.112, 0.035, 0.76, k % 5 ? 0.022 : 0.045, STEEL);      // padded below, bars where his face is
     const m = D.mesh(C.M.paint, "gate-doors"), im = new THREE.InstancedMesh(m.geometry, C.M.paint, STALLS * 2); im.name = "course-gate-doors"; im.castShadow = !PHONE; im.frustumCulled = false; im.userData.dynamic = true; grp.add(im); C.doors = im;
    const g = gateOf(C), id = g.id || "6f"; g.id = null; placeGate(C, id); yield;
  }
  const mt = new THREE.Matrix4(), qt = new THREE.Quaternion(), vt = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), YA = new THREE.Vector3(0, 1, 0);
  // each stall's two leaves meet in a shallow V; let go, they fly forward past square
  // where the gate is and what it does; asked for before it stands
  const gateOf = C => C.gate || (C.gate = { id: null, open: 0, want: 0, off: 0, s: 0, t: 0 });
  function swing(C) {
    if (!C.doors) return;
    const k = C.gate.open, e = k < 1 ? k * k * (3 - 2 * k) : 1 + Math.sin((k - 1) * 9) * 0.06 * Math.exp(-(k - 1) * 4), a = mix(0.42, 1.92, e);
    for (let i = 0; i < STALLS; i++) for (const s of [0, 1]) { const z = GD0 + (i + s) * LANE + (s ? -0.1 : 0.1); qt.setFromAxisAngle(YA, s ? PI - a : a); vt.set(0, 1.42, z); mt.compose(vt, qt, one); C.doors.setMatrixAt(i * 2 + s, mt); } C.doors.instanceMatrix.needsUpdate = true;
  }
  const distOf = id => SPEC.distances.find(d => d.id === id) || SPEC.distances[2], q1 = {};
  function placeGate(C, id) {
    const d = distOf(id), g = gateOf(C), O = C.oval; O.from = d.chute ? d.gateS - 60 : Infinity; if (g.id !== d.id || g.off || g.want) { g.id = d.id; g.s = d.gateS; g.off = 0; g.t = 0; g.want = g.open = 0; swing(C); setGate(C); }
  }
  function setGate(C) {
    if (!C.gateG) return;
    const g = C.gate, O = C.oval, k = K.smooth(g.off), s = g.s - 9 * k; O.local(s, W * k * 0.965, q1); C.gateG.position.set(q1.x, q1.y, q1.z); C.gateG.rotation.y = -(q1.heading + k * PI / 2); C.gateG.updateMatrixWorld(true);
    for (const c of g.cols || []) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); const j = C.site.cols.indexOf(c); if (j >= 0) C.site.cols.splice(j, 1); } g.cols = [];
    if (k === 0) for (let i = 0; i <= STALLS; i++) { const a = {}, b2 = {}; O.local(g.s - 0.1, GD0 + i * LANE, a); O.local(g.s - 3, GD0 + i * LANE, b2); g.cols.push(C.site.fence(a.x, a.z, b2.x, b2.z, 0.16, 0, 1.7)); }
    else if (k === 1) { const a = {}, b2 = {}; O.local(g.s - 9 - GD0, W - 2.4, a); O.local(g.s - 9 - GD0 - STALLS * LANE, W - 2.4, b2); g.cols.push(C.site.fence(a.x, a.z, b2.x, b2.z, 3.2, 0, 3)); }
    CBZ.markCollidersDirty?.();
  }

  // ================================================================== the board, and the screens in the hall
  const AMBER = "#ffc549", PALE = "#e9efe4", DIMC = "#7d8d7c", CLOTH = ["#c22b2f", "#f4f1e6", "#1f4fa0", "#f2c81e", "#1f7a3d", "#1a1a1a", "#ee7a1d", "#f29ab4", "#2aa9b5", "#7a3d96"];
  const money = v => "$" + Math.round(v || 0).toLocaleString("en-US"), frac = r => r.scratched ? "SCR" : r.frac || (r.odds ? r.odds.toFixed(1) : "-");
  const clock = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0"); };
  const PHASE = { betting: "BETTING OPEN", post: "AT THE POST", racing: "THEY'RE OFF", photo: "PHOTO FINISH", official: "OFFICIAL" };
  function cloth(x, n, X, Y, z) { x.fillStyle = CLOTH[(n - 1) % 10]; x.fillRect(X, Y, z, z); x.fillStyle = n === 2 || n === 4 || n === 8 ? "#111" : "#fff"; x.font = `bold ${z * 0.76}px Arial`; x.textAlign = "center"; x.fillText(n, X + z / 2, Y + z * 0.54); }
  function tote(C, s) {
    if (!C.board) return; const R1 = s && s.race || {}, runners = (s && s.runners) || [], sec = s ? Math.max(0, Math.floor(s.clock || 0)) : 0, racing = s && s.phase === "racing", order = racing ? runners.filter(r => !r.scratched).slice().sort((a, b) => (a.place || 99) - (b.place || 99)).map(r => r.num) : [];
    const key = s ? [s.phase, racing ? sec : Math.ceil(sec / (sec > 60 ? 60 : 5)), R1.no, runners.map(r => frac(r) + (r.scratched ? "x" : "")).join(), order.join(), (s.result || []).join(), s.photo, s.pools && Math.round(s.pools.win / 50)].join("|") : "none";
    C.board.redraw(key, (x, w, h) => {
      const f = (z, b) => { x.font = `${b || "bold"} ${z * h}px "Arial Narrow", Arial, sans-serif`; }, tx = (str, X, Y, col, al, mw) => { x.fillStyle = col; x.textAlign = al || "left"; x.fillText(str, X * w, Y * h, mw ? mw * w : undefined); };
      x.fillStyle = "#0a0f0c"; x.fillRect(0, 0, w, h); x.textBaseline = "middle"; x.fillStyle = "#12201a"; x.fillRect(0, 0, w * 0.17, h); x.fillRect(w * 0.79, 0, w * 0.21, h);
      if (!s) { f(0.4); tx(NAME.toUpperCase(), 0.48, 0.42, AMBER, "center"); f(0.16); tx("SIX FURLONGS OF DIRT SINCE " + YEAR, 0.48, 0.74, PALE, "center"); return; }
      f(0.12); tx("RACE", 0.012, 0.13, DIMC, "left", 0.046); f(0.42); tx(R1.no || "", 0.012, 0.4, AMBER, "left", 0.05); f(0.115); tx(R1.distance || "", 0.07, 0.13, PALE, "left", 0.094); tx(money(R1.purse), 0.07, 0.29, PALE, "left", 0.094); f(0.095); tx(String(R1.cls || ""), 0.07, 0.45, DIMC, "left", 0.094); f(0.13); tx(PHASE[s.phase] || "", 0.012, 0.7, s.phase === "betting" ? "#7fe08a" : s.phase === "official" ? AMBER : "#ff7a5c", "left", 0.152); f(0.15); tx(racing ? clock(sec) : s.phase === "betting" ? (sec > 60 ? Math.ceil(sec / 60) + " MIN TO POST" : "POST IN " + Math.ceil(sec / 5) * 5) : "", 0.012, 0.88, PALE, "left", 0.152);
      const n = Math.max(1, runners.length), cw = 0.62 / n;
      if (racing || s.phase === "photo") { f(0.13); tx(racing ? "RUNNING ORDER" : "WAIT FOR THE PHOTO. HOLD ALL TICKETS", 0.18, 0.12, DIMC); (order.length ? order : (s.result || [])).slice(0, 10).forEach((num, i) => { cloth(x, num, w * (0.18 + i * 0.061), h * 0.25, h * 0.27); const r = runners.find(q => q.num === num); f(0.13); tx(frac(r || {}), 0.18 + i * 0.061 + 0.026, 0.65, AMBER, "center"); f(0.105); tx(["1st", "2nd", "3rd"][i] || (i + 1) + "th", 0.18 + i * 0.061 + 0.026, 0.86, DIMC, "center"); }); }
      else runners.forEach((r, i) => { const X = 0.175 + i * cw; x.fillStyle = i & 1 ? "#0f1814" : "#0a0f0c"; x.fillRect(X * w, 0, cw * w, h); cloth(x, r.num, (X + cw / 2) * w - h * 0.12, h * 0.05, h * 0.24); f(0.27); tx(frac(r), X + cw / 2, 0.5, r.scratched ? "#7a4a3c" : AMBER, "center", cw * 0.74); f(0.085); String(r.name || "").split(" ").slice(0, 2).forEach((q, k) => tx(q, X + cw / 2, 0.7 + k * 0.09, r.mine ? "#8ff0a0" : PALE, "center", cw * 0.9)); f(0.075); tx(r.ml ? "M/L " + r.ml : "", X + cw / 2, 0.92, DIMC, "center", cw * 0.9); });
      const P = s.payouts, res = s.result || []; f(0.11); if (P && res.length && s.phase === "official") { tx("WIN", 0.862, 0.11, DIMC, "center"); tx("PLACE", 0.915, 0.11, DIMC, "center"); tx("SHOW", 0.97, 0.11, DIMC, "center"); res.slice(0, 3).forEach((num, i) => { const Y = 0.3 + i * 0.23; cloth(x, num, w * 0.8, h * (Y - 0.1), h * 0.2); f(0.13); const pay = (L) => { const q = Array.isArray(L) ? L.find(o => o && o.num === num) : L && L.num === num ? L : null; return q ? Number(q.pays).toFixed(2) : ""; }; if (i < 1) tx(pay(P.win), 0.862, Y, AMBER, "center"); if (i < 2) tx(pay(P.place), 0.915, Y, AMBER, "center"); tx(pay(P.show), 0.97, Y, AMBER, "center"); }); if (P.exacta) { f(0.095); tx("EXACTA " + (P.exacta.nums || []).join("-") + "  " + money(P.exacta.pays), 0.8, 0.94, PALE); } }
      else if (s.pools) { tx("POOLS", 0.8, 0.12, DIMC); [["WIN", s.pools.win], ["PLACE", s.pools.place], ["SHOW", s.pools.show], ["EXACTA", s.pools.exacta]].forEach(([a, v], i) => { f(0.125); tx(a, 0.8, 0.32 + i * 0.185, PALE); tx(money(v), 0.99, 0.32 + i * 0.185, AMBER, "right"); }); }
    });
    if (C.hallB) C.hallB.redraw(key, (x, w, h) => {
      const f = z => { x.font = `bold ${z * h}px "Arial Narrow", Arial, sans-serif`; }, tx = (str, X, Y, col, al, mw) => { x.fillStyle = col; x.textAlign = al || "left"; x.fillText(str, X * w, Y * h, mw ? mw * w : undefined); }; x.fillStyle = "#0b1420"; x.fillRect(0, 0, w, h); x.textBaseline = "middle"; x.fillStyle = "#16314b"; x.fillRect(0, 0, w, h * 0.15);
      f(0.085); tx(s ? "RACE " + (R1.no || "") + "   " + (R1.name || "") : NAME, 0.02, 0.078, "#fff", "left", 0.6); tx(s ? s.phase === "betting" ? "POST IN " + clock(Math.ceil(sec / 5) * 5) : PHASE[s.phase] : "", 0.98, 0.078, AMBER, "right"); if (!s) return;
      const rows = Math.max(8, runners.length), rh = 0.79 / rows; f(0.044); ["", "HORSE", "JOCKEY", "M/L", "ODDS"].forEach((c, i) => tx(c, [0.02, 0.1, 0.52, 0.8, 0.98][i], 0.18, "#7fa0bd", i > 2 ? "right" : "left")); runners.forEach((r, i) => { const Y = 0.21 + i * rh; x.fillStyle = i & 1 ? "#0e1b2b" : "#122236"; x.fillRect(0, Y * h, w, rh * h); cloth(x, r.num, w * 0.02, (Y + rh * 0.12) * h, rh * 0.76 * h); f(rh * 0.6); tx(r.name || "", 0.1, Y + rh * 0.54, r.scratched ? "#667" : r.mine ? "#8ff0a0" : "#fff", "left", 0.4); f(rh * 0.48); tx(r.jockey || "", 0.52, Y + rh * 0.54, "#a9bccd", "left", 0.2); tx(r.ml || "", 0.8, Y + rh * 0.54, "#a9bccd", "right"); f(rh * 0.7); const won = (s.result || []).indexOf(r.num); tx(s.phase === "official" && won >= 0 && won < 3 ? ["1ST", "2ND", "3RD"][won] : frac(r), 0.98, Y + rh * 0.54, AMBER, "right"); });
    });
  }

  // ================================================================== the betting hall, under the seats
  const CAGE = { x0: -40, x1: -4, z0: 62.4, z1: 66.4 }, WN = 12, WP = 3;                       // the clerks' block: windows down both of its long sides
  const TICKET = [0xf4efe2, 0xe9dcc0, 0xf2c9c0, 0xd9e6ea];
  function* hall(C, G2) {
    const b = C.bags(), P = b.p, X = b.c, S = C.site, H = HALL, y = H.y, top = H.h; for (const k of ["p", "c", "s"]) b[k].lit = LIT.room;
    // ---- floor: terrazzo in squares with brass between, carpet where one sits
    for (let i = 0; i < 24; i++) for (let j = 0; j < 8; j++) P.flat(H.x0 + i * 3, H.x0 + i * 3 + 3, H.z0 + j * 2.975, H.z0 + j * 2.975 + 2.975, y, (i + j) & 1 ? 0xc9bfa8 : 0xb7ab92);
    const rug = (x0, x1, z0, z1, a, c) => { P.flat(x0, x1, z0, z1, y + 0.012, a); P.flat(x0 + 0.25, x1 - 0.25, z0 + 0.25, z1 - 0.25, y + 0.016, c); P.flat(x0 + 0.4, x1 - 0.4, z0 + 0.4, z1 - 0.4, y + 0.02, a); }; rug(1, 11.4, 52.4, 73.6, 0x6b2326, 0xb8913f); rug(-58.6, -47.6, 52.4, 60, 0x1f4030, 0xb8913f);
    P.quad([H.x0, top, H.z0], [H.x1, top, H.z0], [H.x1, top, H.z1], [H.x0, top, H.z1], 0xe9e0cb);
    for (let i = 0; i <= 9; i++) P.box(H.x0 + i * 8, top - 0.16, 63, 0.4, 0.32, 23.6, 0xdcd0b4); for (const z of [57, 69.6]) P.box(-24, top - 0.14, z, 72, 0.28, 0.4, 0xdcd0b4);
    // lamps: brass rings with globes
    for (let i = 0; i < 9; i++) for (const z of [57, 69.6]) { const x = H.x0 + 4 + i * 8; P.rod(x, top, z, x, top - 0.7, z, 0.02, BRASS, 5); P.lathe(x, top - 0.86, z, [[0.75, 0], [0.8, 0.05], [0.75, 0.1], [0.7, 0.05], [0.75, 0]], 16, BRASS); P.in(LIT.on, B => { for (let k = 0; k < 6; k++) { const a = k * PI / 3; B.lathe(x + Math.cos(a) * 0.75, top - 1, z + Math.sin(a) * 0.75, [[0, 0], [0.11, 0.06], [0.11, 0.16], [0, 0.22]], 7, 0xfff0cf); } }); }
    yield;
    // ---- walls: cream over a walnut dado
    P.wall("x", H.x0, H.x1, H.z0 - 0.06, 0.24, 0, top, 0xe6dbc2, TUN.map(t => [t[0], t[1], 0, 3.2]), S); for (const [x, s] of [[H.x0, 1], [H.x1, -1]]) { P.box(x, top / 2, 63.1, 0.24, top, 23.8, 0xe6dbc2); S.solid(x - 0.12, x + 0.12, H.z0, H.z1, 0, top); P.box(x + s * 0.15, 0.7, 63.1, 0.06, 1.2, 23.6, WALNUT); P.box(x + s * 0.17, 1.32, 63.1, 0.1, 0.07, 23.6, OAK); }
    let q = H.x0; for (const t of [...TUN, [H.x1, H.x1]]) { P.box((q + t[0]) / 2, 0.7, H.z0 + 0.09, t[0] - q, 1.2, 0.06, WALNUT); P.box((q + t[0]) / 2, 1.32, H.z0 + 0.11, t[0] - q, 0.07, 0.1, OAK); for (const e of t[0] < H.x1 ? [t[0] - 0.06, t[1] + 0.06] : []) P.box(e, 1.7, H.z0 + 0.1, 0.22, 3.4, 0.16, WALNUT); if (t[0] < H.x1) P.box((t[0] + t[1]) / 2, 3.35, H.z0 + 0.1, 4.5, 0.34, 0.18, WALNUT); q = t[1]; }
    P.box(-24, 4.0, 74.8, 72, 1.3, 0.06, 0xe6dbc2); P.box(-24, 0.62, 74.76, 72, 1, 0.05, WALNUT);
    for (let i = 1; i < 9; i++) { const x = H.x0 + i * 8; for (const z of [57, 69.6]) { if (x > TUN[0][0] - 1 && x < TUN[0][1] + 1 && z < 60) continue; P.box(x, top / 2, z, 0.5, top, 0.5, 0xe6dbc2); P.box(x, 0.7, z, 0.6, 1.3, 0.6, WALNUT); P.box(x, top - 0.36, z, 0.74, 0.3, 0.74, BRASS); S.solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0, top); } }
    // pictures of old winners along the walls
    for (let i = 0; i < 9; i++) { const z = 53.4 + i * 2.5; for (const s of [-1, 1]) { if ((s < 0 ? [56.5] : [58, 68.5]).some(o => Math.abs(z - o) < 2.1)) continue; const x = s < 0 ? H.x0 + 0.16 : H.x1 - 0.16; P.box(x, 2.3, z, 0.05, 1.06, 1.46, BRASS); b.s.board(x - s * 0.032, 2.3, z, 1.36, 0.97, T.photo[(i + (s > 0 ? 3 : 0)) % OLD.length], -s * PI / 2); } }
    yield;
    // ---- the cage: twelve windows to a side, their clerks between
    const c = CAGE, cx = (c.x0 + c.x1) / 2, cl = c.x1 - c.x0; C.windows = [];
    for (const [z, s, sign] of [[c.z0, -1, T.show], [c.z1, 1, T.cash]]) {
      P.box(cx, 0.6, z, cl, 0.98, 0.46, WALNUT); P.box(cx, 1.11, z + s * 0.04, cl + 0.1, 0.05, 0.66, 0x2b2f2c); P.box(cx, 0.17, z + s * 0.24, cl, 0.12, 0.04, BRASS); P.box(cx, 3.3, z, cl, 1.3, 0.4, WALNUT); P.box(cx, 2.62, z + s * 0.22, cl, 0.06, 0.06, BRASS); P.box(cx, 3.98, z, cl + 0.3, 0.1, 0.6, OAK); S.solid(c.x0, c.x1, z - 0.3, z + 0.3, 0, 1.14); S.solid(c.x0, c.x1, z - 0.2, z + 0.2, 1.16, 4, { grille: true });      // the counter, and the grille on it with a slot for a hand
      for (let i = 0; i <= WN; i++) { const x = c.x0 + i * WP; P.box(x, 1.9, z + s * 0.06, 0.3, 1.6, 0.42, WALNUT); P.box(x, 1.9, z + s * 0.28, 0.1, 1.5, 0.03, BRASS); P.box(x, 0.62, z + s * 0.25, 0.3, 0.9, 0.05, 0x4a2c1a); }
      for (let i = 0; i < WN; i++) {
        const x = c.x0 + (i + 0.5) * WP, n = s < 0 ? i + 1 : WN - i, sec = s > 0 && i === 10, open = sec || (i * 5 + (s < 0 ? 0 : 3)) % 12 < 7;
        for (let k = 0; k < 7; k++) if (k !== 3) P.rod(x - 1.05 + k * 0.35, 1.5, z, x - 1.05 + k * 0.35, 2.62, z, 0.012, BRASS, 5); P.box(x, 1.5, z, 2.6, 0.03, 0.03, BRASS); b.g.quad([x - s * -1.3, 1.52, z], [x + s * -1.3 * -1 * -1, 1.52, z], [x + s * -1.3 * -1 * -1, 2.6, z], [x - s * -1.3, 2.6, z], 0xffffff);
        b.s.board(x, 2.95, z + s * 0.23, 0.46, 0.46, T.num[(n - 1) % 16], s < 0 ? PI : 0); P.box(x, 1.18, z - s * 0.12, 0.46, 0.08, 0.34, 0x24282b); P.box(x + 0.2, 1.4, z - s * 0.24, 0.42, 0.34, 0.05, 0x14181b, 0, -s * 0.2); P.in(LIT.on, B => B.box(x + 0.2, 1.4, z - s * 0.275, 0.36, 0.27, 0.01, 0x6fa3c8, 0, -s * 0.2)); P.box(x - 0.55, 1.16, z + s * 0.1, 0.2, 0.05, 0.28, 0xf4efe2);
        if (open) { const p = C.post(x, z - s * 0.72, y, 0, s, { job: "Betting clerk", outfit: 0x7c1f22, window: n, on: ped => clerkOf(C, ped, sec) }); if (sec) { C.office = p; b.s.board(x, 2.45, z + s * 0.29, 2.5, 0.36, T.sec, 0); P.box(x, 2.45, z + s * 0.25, 2.6, 0.44, 0.05, BRASS); } else C.windows.push(p); } else b.s.board(x, 2.05, z + s * 0.05, 0.9, 0.3, T.closed, s < 0 ? PI : 0);
        if (i % 4 === 1) { P.lathe(x, y, z - s * 1.2, [[0.22, 0], [0.22, 0.03], [0.03, 0.05], [0.03, 0.62]], 8, 0x8d9296); P.lathe(x, y + 0.62, z - s * 1.2, [[0.2, 0], [0.2, 0.07], [0, 0.08]], 10, 0x23282b); }
      }
      for (const o of [-10, 10]) b.s.board(cx + o, 3.56, z + s * 0.22, 5, 0.52, sign, s < 0 ? PI : 0);
    }
    for (const x of [c.x0, c.x1]) { P.box(x, 1.75, (c.z0 + c.z1) / 2, 0.16, 3.5, c.z1 - c.z0, 0xe6dbc2); P.box(x, 0.7, (c.z0 + c.z1) / 2, 0.2, 1.2, c.z1 - c.z0, WALNUT); S.solid(x - 0.1, x + 0.1, c.z0, c.z1, 0, 4); } P.flat(c.x0, c.x1, c.z0, c.z1, y + 0.01, 0x3a4a40);
    yield;
    // ---- the bar along the west wall
    const bx = -57.4; P.box(bx + 1.5, 0.62, 66.8, 0.62, 1.02, 11, WALNUT); P.box(bx + 1.5, 1.15, 66.8, 0.86, 0.06, 11.3, 0x3a2416); P.box(bx + 1.86, 0.3, 66.8, 0.05, 0.05, 11, BRASS); S.solid(bx + 1.1, bx + 1.9, 61.2, 72.4, 0, 1.2); P.box(H.x0 + 0.4, 1.9, 66.8, 0.5, 3.6, 10.6, WALNUT); P.in(LIT.dim, B => B.box(H.x0 + 0.67, 2.3, 66.8, 0.03, 1.7, 9.6, 0x9fb0b2)); b.s.board(H.x0 + 0.72, 3.55, 66.8, 3.4, 0.6, T.bar, PI / 2);
    for (let r = 0; r < 3; r++) { P.box(H.x0 + 0.82, 1.5 + r * 0.5, 66.8, 0.34, 0.03, 9.6, OAK); for (let i = 0; i < 44; i++) { if (hash(i, r) < 0.14) continue; const z = 62.2 + i * 0.21, h = 0.24 + hash(i, r + 5) * 0.1; P.lathe(H.x0 + 0.8 + (hash(i, r + 9) - 0.5) * 0.1, 1.52 + r * 0.5, z, [[0.034, 0], [0.034, h * 0.6], [0.013, h * 0.78], [0.013, h]], 6, [0x6a3410, 0x2f5c33, 0xc9a24c, 0xd8d2bd, 0x7a1f22, 0x274a66][(hash(i, r + 3) * 6) | 0]); } }
    for (let i = 0; i < 9; i++) { const z = 62 + i * 1.2; P.lathe(bx + 2.5, y, z, [[0.2, 0], [0.2, 0.03], [0.03, 0.06], [0.03, 0.72]], 8, BRASS); P.lathe(bx + 2.5, y + 0.72, z, [[0.17, 0], [0.19, 0.04], [0.17, 0.09], [0, 0.1]], 10, 0x6b2326); if (i % 2) P.lathe(bx + 1.6, 1.18, z + 0.4, [[0.03, 0], [0.04, 0.13], [0.035, 0.13], [0.026, 0.02]], 8, 0xd9a441); } for (const z of [64, 69]) { P.rod(bx + 1.4, 1.18, z, bx + 1.4, 1.56, z, 0.03, BRASS, 8); P.rod(bx + 1.4, 1.52, z, bx + 1.56, 1.52, z, 0.02, BRASS, 6); }
    C.post(bx + 0.55, 65, y, 1, 0, { job: "Bartender", outfit: 0x1d1d20 });
    // ---- somewhere to sit: sofas and club chairs on the red carpet, screens over them
    const chair = (x, z, ry, w, hex) => P.at(x, y, z, ry, B => { B.box(0, 0.24, 0, w, 0.28, 0.82, hex); B.box(0, 0.42, 0.04, w - 0.34, 0.14, 0.7, hex); B.box(0, 0.62, -0.36, w, 0.6, 0.2, hex, 0, -0.14); for (const s of [-1, 1]) { B.box(s * (w / 2 - 0.09), 0.44, 0.02, 0.18, 0.44, 0.86, hex); for (const f of [-0.34, 0.34]) B.box(s * (w / 2 - 0.12), 0.05, f, 0.06, 0.1, 0.06, WALNUT); } if (w > 1.4) B.box(0, 0.5, 0.02, 0.02, 0.05, 0.68, 0x3a1414); });
    for (const z of [55.4, 60.6, 66, 71]) { chair(4.2, z, PI / 2, 2.1, 0x5a2a1c); chair(8.4, z, -PI / 2, 2.1, 0x5a2a1c); chair(6.3, z - 1.75, 0, 0.92, 0x23402f); P.box(6.3, y + 0.42, z, 1, 0.05, 1.3, WALNUT); for (const [i, k] of [[-0.42, -0.55], [0.42, -0.55], [0.42, 0.55], [-0.42, 0.55]]) P.box(6.3 + i, y + 0.2, z + k, 0.05, 0.4, 0.05, WALNUT); S.solid(3.7, 4.7, z - 1.05, z + 1.05, 0, 0.9); S.solid(7.9, 8.9, z - 1.05, z + 1.05, 0, 0.9); S.solid(5.8, 6.8, z - 0.65, z + 0.65, 0, 0.56); paper(b, 6.2, y + 0.45, z + 0.2, 0.3); P.lathe(6.55, y + 0.45, z - 0.3, [[0.07, 0], [0.09, 0.03], [0.06, 0.03]], 8, 0x9fb3b8); }
    // high tables to lean on, with what was left on them
    for (const [x, z] of [[-34, 54.6], [-28, 58.6], [-20, 54.6], [-12, 58.4], [-52, 55], [-54.5, 58.2], [-49.6, 58.4], [-30, 71.6], [-20, 72.2], [-10, 71]]) { P.lathe(x, y, z, [[0.3, 0], [0.3, 0.03], [0.05, 0.08], [0.04, 1.04]], 10, 0x2b2f2c); P.lathe(x, y + 1.04, z, [[0.4, 0], [0.42, 0.02], [0.4, 0.045], [0, 0.046]], 16, OAK); S.solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0, 1.1); paper(b, x - 0.1, y + 1.09, z + 0.08, hash(x, z) * 3); P.lathe(x + 0.2, y + 1.086, z - 0.1, [[0.03, 0], [0.036, 0.12], [0.03, 0.12], [0.026, 0.02]], 8, 0xe8dfc6); for (let k = 0; k < 2; k++) { const a = hash(x + k, z) * 6.3, w = [x + Math.cos(a) * 0.85, z + Math.sin(a) * 0.85]; C.standing.push([w[0], y, w[1], x - w[0], z - w[1], "talk"]); } }
    for (let i = 0; i < WN; i += 2) if (i !== 4) for (let k = 0; k < 1 + (i % 3); k++) C.standing.push([CAGE.x0 + (i + 0.5) * WP + (hash(i, k) - 0.5) * 0.3, y, CAGE.z0 - 0.95 - k * 0.85, 0, 1]);
    // programmes, by the doors
    P.box(-46.5, 0.62, 71.4, 2, 1, 0.8, 0x7c1f22); P.box(-46.5, 1.14, 71.4, 2.2, 0.05, 1, OAK); b.s.board(-46.5, 2.5, 71.7, 2.3, 0.48, T.prog, 0); P.box(-46.5, 2.5, 71.62, 2.5, 0.6, 0.1, WALNUT); for (const s of [-1.1, 1.1]) P.rod(-46.5 + s, 1.1, 71.6, -46.5 + s, 2.8, 71.6, 0.03, BRASS, 6); S.solid(-47.6, -45.4, 70.9, 71.9, 0, 1.2); for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) paper(b, -47.2 + i * 0.36, 1.17 + k * 0.012, 71.5, (hash(i, k) - 0.5) * 0.2); C.post(-46.5, 70.3, y, 0, 1, { job: "Programme seller", outfit: 0x7c1f22 });
    // the floor of a betting hall: tickets, torn and whole, thickest below the windows
    const drop = PHONE ? 260 : 700; for (let i = 0; i < drop; i++) { const u = hash(i, 41), z = hash(i, 42) < 0.6 ? CAGE.z0 - 0.4 - Math.pow(hash(i, 43), 1.6) * 6 : H.z0 + 0.4 + hash(i, 44) * 23, x = H.x0 + 0.5 + u * 71; if (x > CAGE.x0 && x < CAGE.x1 && z > CAGE.z0 - 0.3 && z < CAGE.z1 + 0.3) continue; const w = 0.1 + hash(i, 46) * 0.05, a = hash(i, 47) * 3.2; P.at(x, y + 0.022 + hash(i, 48) * 0.006, z, a, B => B.flat(-w, w, -0.035, 0.035, 0, TICKET[i & 3])); }
    for (const [x, z] of [[-43.6, 52.2], [-8.4, 52.2], [-39, 74], [-12, 74]]) { P.lathe(x, y, z, [[0.24, 0], [0.28, 0.72], [0.3, 0.74], [0.26, 0.76], [0.2, 0.6]], 12, 0x2b2f2c); S.solid(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, 0.8); }
    yield;
    // ---- the odds, on every screen
    if (!C.hallB) C.hallB = new K.Board(PHONE ? 512 : 1024, PHONE ? 320 : 640, C.U, "course-odds"); const scr = [], put = (x, y2, z, w, ry) => { const h = w * 0.625; P.at(x, y2, z, ry, B => B.box(0, 0, -0.05, w + 0.1, h + 0.1, 0.08, 0x101214)); const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x, y2, z); scr.push(g); };
    for (let i = 0; i < 8; i++) put(CAGE.x0 + 2.25 + i * 4.5, 3.36 - 0.02, CAGE.z0 - 0.62, 1.7, PI); for (const x of [-34, -24, -14]) put(x, 3.35, H.z0 + 0.32, 1.9, 0); for (const z of [58, 68.5]) put(H.x1 - 0.28, 3.1, z, 2.6, -PI / 2); put(H.x0 + 0.3, 3.1, 56.5, 2.6, PI / 2); put(-30, 3.3, CAGE.z1 + 0.62, 1.8, 0); put(-14, 3.3, CAGE.z1 + 0.62, 1.8, 0);
    for (let i = 0; i < 8; i++) P.bar(CAGE.x0 + 2.25 + i * 4.5, 3.9, CAGE.z0 - 0.58, CAGE.x0 + 2.25 + i * 4.5, 3.9, CAGE.z0, 0.05, IRON);
    const sm = new THREE.Mesh(THREE.BufferGeometryUtils.mergeBufferGeometries(scr), C.hallB.m); sm.name = "course-odds"; sm.userData.dynamic = true; G2.add(sm); C.hallB.key = null; tote(C, C.state || null);
    C.lay(G2, b, "hall", { cast: false, far: 190 }); yield;
  }
  const paper = (b, x, y, z, a) => b.s.at(x, y, z, a, B => B.quad([-0.11, 0, 0.15], [0.11, 0, 0.15], [0.11, 0, -0.15], [-0.11, 0, -0.15], 0xffffff, T.page));

  // losing tickets, let fall where people stood; how many lie there now is how much of the mesh is drawn (torn, below)
  function* tickets(C, G2) {
    const B = new K.Bag(), N = PHONE ? 300 : 1100; for (let i = 0; i < N; i++) { const rail = hash(i, 81) < 0.6, x = (hash(i, 82) + hash(i, 83) - 1) * 118 - 26, z = rail ? W + 1 + Math.pow(hash(i, 84), 1.7) * 5 : 27 + hash(i, 85) * 12.4, w = 0.045 + hash(i, 86) * 0.055; B.at(x, G + 0.034 + hash(i, 88) * 0.006, z, hash(i, 87) * 3.2, q => q.flat(-w, w, -0.035, 0.035, 0, TICKET[i & 3])); }
    const m = C.torn = B.mesh(C.M.marks, "course-horse-tickets", { cast: false, laid: true }); m.geometry.setDrawRange(0, 0); C.tornN = N; C.tornK = C.tornK || 0.12; G2.add(m); m.updateMatrixWorld(true); yield;
  }
  function torn(C, dt) {
    const ph = C.state && C.state.phase, to = ph === "official" ? 1 : ph === "racing" ? C.tornK : 0.12, k = C.tornK = to > C.tornK ? Math.min(to, C.tornK + dt * 0.16) : Math.max(to, C.tornK - dt * 0.016); C.torn.geometry.setDrawRange(0, Math.floor(k * C.tornN) * 6);
  }

  // what a clerk at a window does for you: takes a bet, or (the race secretary) your own horse's name
  function clerkOf(C, ped, sec) {
    const I = CBZ.interactions, D = () => CBZ.derby, label = sec ? "Enter a horse" : C.id === "dog" ? "Bet dogs" : "Bet horses"; ped._courseClerk = C.id; if (!I || !I.registerFor) return; CBZ.cityVerbWord?.keep?.(label);
    I.registerFor(ped, { id: sec ? "course-enter" : "course-bet", prio: 60, campaignSafe: true, label, canShow: p => !!D() && !p.dead && !p.surrender && !p.rage, onSelect: p => sec ? D().office(C.id, p) : D().window(C.id, p) });
  }
  K.clerkOf = clerkOf;

  // ================================================================== horses at home, and the ground staff's machines
  // where a racehorse of yours can be put up (city/stable.js asks it of whoever leads him by)
  const HOME = "course:horse", BOXES = 8, boxOf = i => i * 2 % SN + (i * 2 >= SN ? 1 : 0);
  function* residents(C, G2) {
    if (!CBZ.horses) return; const S = CBZ.stable;
    { const H = C.bronze = CBZ.horses.make({ breed: "thoroughbred", coat: "bay", sex: "stallion", seed: 1887 }), w = C.site.w(PAD.x, PAD.z); if (H) {        // the bronze in the middle of the paddock
      H.group.traverse(o => { if (!o.isMesh) return; const was = o.material, m = o.material = was.clone(); if (o.name === "hair") { m.onBeforeCompile = was.onBeforeCompile; m.customProgramCacheKey = was.customProgramCacheKey; } else { m.map = m.normalMap = null; m.vertexColors = false; } m.color.setHex(0x5a4426); if (m.specular) m.specular.setHex(0x8a7448); m.shininess = 38; });
      C.site.root.add(H.group); H.drive(0.016, { x: w[0], y: 1.57, z: w[1], heading: C.site.heading(PI), ground: 1.57 }); } } yield;
    if (S && S.place) { const w = C.site.w(BARNS[0][0], BARNS[0][1] + 7); S.place({ id: HOME, name: NAME, stalls: BOXES, x: w[0], z: w[1], reach: 34 }); leadOut(C); }
    C.home = []; for (let i = 0; i < BOXES; i++) { settle(C, i); yield; }
  }
  // who stands in a box: one of yours, or one of the course's own
  function settle(C, i) {
    const S = CBZ.stable, r = S && S.at ? S.at(HOME)[i] || null : null, was = C.home[i], id = r ? r.id : null; if (was && was.id === id) return; if (was) was.H?.dispose();
    const st = C.stalls[boxOf(i)], w = C.site.w(st[0], st[1]), o = C.home[i] = { H: null, id, rec: r, x: w[0], y: 1.5, z: w[1], h: C.site.heading(st[2]) }; if (!r && i >= (PHONE ? 3 : 6)) return;
    o.H = CBZ.horses.make(r ? { breed: r.breed, coat: r.coat, sex: r.sex, seed: r.seed, marks: r.marks } : { breed: "thoroughbred", coat: ["bay", "chestnut", "dark_bay", "grey", "black", "bay"][i], sex: i & 1 ? "mare" : "stallion", seed: 700 + i }); if (o.H) { C.site.root.add(o.H.group); o.H.group.userData.dynamic = true; stands(C, o, 0.016); }
  }
  const stands = (C, o, dt) => o.H.drive(dt, { x: o.x, z: o.z, y: G + 0.04, heading: o.h, ground: G + 0.04, lookYaw: Math.sin(C.t * 0.3 + o.x) * 0.5 });
  function leadOut(C) {
    const I = CBZ.interactions, L2 = []; if (leadOut.done || !I || !I.registerFixtures) return; leadOut.done = true; CBZ.cityVerbWord?.keep?.("Lead out");
    I.registerFixtures({ id: "course-box", kind: "course-box", prio: 9, thumb: true, reach: () => 4.6, dot: () => 0.72, name: o => o.rec.name,
      list: (c, x, z) => { L2.length = 0; const K2 = CBZ.courses.horse && CBZ.courses.horse._c; for (const o of (K2 && K2.home) || []) if (o.rec && Math.hypot(o.x - x, o.z - z) < 6) L2.push(o); return L2.length ? L2 : null; },
      verbs: [{ id: "course-out", slot: "e", prio: 7, label: "Lead out", canShow: o => !!o.rec, onSelect: o => { const c = Math.cos(o.h), s = Math.sin(o.h); CBZ.stable.saddleUp?.(o.rec.id); CBZ.stable.bringOut(o.rec.id, o.x + c * 5, o.z + s * 5); } }] });
    I.describe?.("course-box", o => ({ label: o.rec.name, note: CBZ.stable.status?.(o.rec.id) || "" }));
  }
  function* machines(C, F) {
    const mk = (name, fn) => { const b = C.bags(), g2 = new THREE.Group(); g2.name = name; g2.userData.dynamic = true; fn(b.p, b); F.add(g2); C.lay(g2, b, name); return g2; }, wheel = (P, x, z, r, w, hex) => P.wheel(x, r, z, r, w, hex);
    // a tractor, and the harrow it draws
    const tr = mk("tractor", P => { const R2 = 0x2c6e36, Y = 0xe6c23a; P.box(0.85, 1.12, 0, 1.9, 0.72, 0.72, R2); P.box(0.85, 1.5, 0, 1.8, 0.06, 0.66, R2); P.box(1.82, 1.05, 0, 0.08, 0.72, 0.66, 0x202422); for (let i = 0; i < 5; i++) P.box(1.87, 0.82 + i * 0.13, 0, 0.02, 0.05, 0.56, 0x555b58); P.box(-0.5, 0.95, 0, 1.3, 0.5, 0.8, R2); P.box(-0.55, 1.42, 0, 0.5, 0.14, 0.52, 0x202020); P.box(-0.82, 1.68, 0, 0.1, 0.5, 0.52, 0x202020); wheel(P, -0.75, 0.72, 0.82, 0.42, Y); wheel(P, -0.75, -0.72, 0.82, 0.42, Y); wheel(P, 1.35, 0.6, 0.45, 0.26, Y); wheel(P, 1.35, -0.6, 0.45, 0.26, Y); for (const s of [-1, 1]) { P.box(-0.75, 1.72, s * 0.72, 1.3, 0.06, 0.46, R2); P.bar(-1.15, 1.7, s * 0.55, -1.05, 2.75, s * 0.55, 0.07, 0x202422); P.bar(0.05, 1.45, s * 0.42, -0.1, 2.75, s * 0.55, 0.06, 0x202422); } P.box(-0.55, 2.78, 0, 1.4, 0.07, 1.3, R2); P.rod(1.1, 1.5, 0.22, 1.1, 2.3, 0.22, 0.04, 0x202422, 7); P.rod(0.1, 1.5, 0, -0.12, 1.72, 0, 0.02, 0x202020, 5); P.lathe(-0.14, 1.72, 0, [[0.17, 0], [0.19, 0.015], [0.17, 0.03], [0.15, 0.015], [0.17, 0]], 12, 0x202020);
      P.bar(-1.2, 0.6, 0, -3, 0.55, 0, 0.12, 0xb8472a); for (const x of [-3, -4.4]) P.box(x, 0.5, 0, 0.12, 0.12, 5.6, 0xb8472a); for (const z of [-2.7, -0.9, 0.9, 2.7]) P.box(-3.7, 0.5, z, 1.5, 0.1, 0.1, 0xb8472a); for (let i = 0; i < 22; i++) for (const x of [-3, -4.4]) P.bar(x, 0.46, -2.7 + i * 0.257 + (x < -4 ? 0.12 : 0), x - 0.16, 0.04, -2.7 + i * 0.257 + (x < -4 ? 0.12 : 0), 0.04, 0x8d9296); P.box(-4.95, 0.14, 0, 0.3, 0.18, 5.8, OAK); });
    yield;
    // the water truck
    const wt = mk("water-truck", P => { P.box(0, 0.75, 0, 7, 0.24, 0.9, 0x24282a); P.box(2.5, 1.55, 0, 1.7, 1.5, 2.2, 0xf1ece0); P.box(2.35, 2.55, 0, 1.3, 0.6, 2.1, 0xf1ece0); P.box(3.02, 2.42, 0, 0.12, 0.72, 1.9, 0x33424a, 0, 0, 0.3); for (const s of [-1, 1]) P.box(2.4, 2.4, s * 1.07, 0.9, 0.56, 0.04, 0x33424a); P.box(3.38, 1.1, 0, 0.14, 0.4, 2.2, 0x9aa0a2); for (const s of [-1, 1]) P.in(LIT.lamp, B => B.rod(3.36, 1.42, s * 0.8, 3.42, 1.42, s * 0.8, 0.14, 0xfff3d0, 10)); P.rod(-3.4, 1.85, 0, 1.4, 1.85, 0, 0.98, 0x2f6a48, 18); P.rod(-3.42, 1.85, 0, -3.3, 1.85, 0, 1.02, 0xf1ece0, 18); P.rod(1.3, 1.85, 0, 1.44, 1.85, 0, 1.02, 0xf1ece0, 18); P.box(-1, 2.85, 0, 2.4, 0.08, 0.5, 0x24282a); for (const [x, d] of [[2.4, 0], [-1.6, 1], [-2.7, 1]]) for (const s of [-1, 1]) { wheel(P, x, s * 0.95, 0.5, 0.3, 0xd8d8d2); if (d) wheel(P, x, s * 0.62, 0.5, 0.26, 0xd8d8d2); } P.rod(-3.7, 0.72, -2.4, -3.7, 0.72, 2.4, 0.05, 0x9aa0a2, 7); });
    C.fleet = [{ g: tr, d: 5.5 }, { g: wt, d: 15.5 }]; C.run = -1; C.fleet.forEach((f, i) => { f.z0 = f.z1 = YARD[i]; drive(C, f, 0); }); park(C, true); yield;
  }
  /* The machines' round, once between two races: they back out of the stable yard onto the track, go once about it and drive
     in again. Whoever left first stands deepest in the yard afterwards, and leaves last the next time. */
  const GAPX = -183, TURN = 8, ARC = TURN * PI / 2, YARD = [40, 54], PACE = 13.5;
  function drive(C, f, u) {
    const O = C.oval, e = f.d + TURN, back = f.z0 - e + ARC, lap = back + O.lap; let x, z, h, y = G, a;
    if (u < f.z0 - e) { x = GAPX; z = f.z0 - u; h = PI / 2; }
    else if (u < back) { a = (u - f.z0 + e) / TURN; x = GAPX - TURN + TURN * Math.cos(a); z = e - TURN * Math.sin(a); h = PI / 2 - a; }
    else if (u < lap) { const was = O.from; O.from = Infinity; O.local(O.wrap(O.lap + GAPX - TURN + u - back), f.d, q1); O.from = was; x = q1.x; z = q1.z; h = q1.heading; y = q1.y; }
    else if (u < lap + ARC) { a = (u - lap) / TURN; x = GAPX - TURN + TURN * Math.sin(a); z = e - TURN * Math.cos(a); h = a; }
    else { x = GAPX; z = Math.min(f.z1, e + u - lap - ARC); h = PI / 2; }
    f.g.position.set(x, y, z); f.g.rotation.y = -h; f.g.updateMatrixWorld(true); return u < back;
  }
  // parked, they are in one's way; driving, not
  function park(C, on) { for (const c of C.parked || []) for (const L2 of [CBZ.colliders, C.site.cols]) { const i = L2.indexOf(c); if (i >= 0) L2.splice(i, 1); } C.parked = on ? C.fleet.map(f => C.site.solid(GAPX - 1.3, GAPX + 1.3, f.z0 - 4.6, f.z0 + 3.6, 0, 2.4)) : []; CBZ.markCollidersDirty?.(); }
  function rounds(C, dt, d) {
    if (C.run < 0) {
      const s = C.state, left = !s ? 1e9 : s.phase === "official" && s.clock < 23 ? s.clock + 80 : s.phase === "betting" ? s.clock : 0; if (d > 500 || left < 99 || C.rest > C.t) return;
      C.run = 0; C.rest = C.t + 60; park(C, false); C.fleet.forEach((f, i) => { f.z0 = YARD[i]; f.z1 = YARD[1 - i]; f.u = -i * 26; });
    }
    let busy = false; for (const f of C.fleet) { const slow = drive(C, f, Math.max(0, f.u)); f.u += dt * PACE * (slow ? 0.4 : 1); if (f.u < C.oval.lap + 110) busy = true; }
    if (!busy) { C.run = -1; C.fleet.reverse(); C.fleet.forEach((f, i) => { f.z0 = YARD[i]; drive(C, f, 0); }); park(C, true); }
  }

  function tick(C, dt, d) {
    const g = C.gate; if (!g || !C.gateG) return;
    if (g.want && g.open < 3) { g.open += dt / 0.16; swing(C); } if (g.want) { g.t += dt; const dd = distOf(g.id); if (g.t > 9 && !dd.chute && g.off < 1) { g.off = Math.min(1, g.off + dt / 14); setGate(C); } }
    if (C.fleet) rounds(C, dt, d);
    if (C.torn) torn(C, dt);
    if (d > 160) return; if (C.home && C.home.length === BOXES && (C.homeT = (C.homeT || 0) - dt) < 0) { C.homeT = 1; for (let i = 0; i < BOXES; i++) settle(C, i); } for (const o of C.home || []) if (o && o.H) stands(C, o, dt);
  }

  // race-day clothes: linen, silk and a hat
  function looks(CG) {
    const L2 = [], M = [[0x2c3650, 0xf0ede4, 0x2c3650], [0xc9b48c, 0xf3efe6, 0xc9b48c], [0x8fa9bf, 0xf3efe6, 0xd9cfb8], [0x4a4f57, 0xf0ede4, 0x4a4f57], [0xe6dcc4, 0xe9c9c4, 0xe6dcc4], [0x5d2430, 0xf0ede4, 0x33353a], [0x3f5b45, 0xf2e9d0, 0xc9b48c]], D = [0xe58fa4, 0xf2d24a, 0x8cc3d6, 0xf4f0e6, 0xd4483c, 0x9ac48a, 0xc79bd0, 0x2f5fa0, 0xf0a36a], S = [0xf0c9a4, 0xc68642, 0x8d5524, 0xe0ac69, 0x5c3a21], HR = [0x2a1d16, 0x4a2f1c, 0x8a6236, 0xb08a4e, 0x9a9a98], HM = [0xe6dcc0, 0x2a2c30, 0x7a6248, 0xd9cdb0], HF = [0xf4f0e6, 0xe58fa4, 0xf2d24a, 0x2a2c30, 0xd4483c, 0x8cc3d6];
    for (let i = 0; i < 40; i++) { const f = i & 1, h = hash(i, 61), hat = hash(i, 66) < (f ? 0.75 : 0.6), c = f ? D[(h * D.length) | 0] : 0, m = M[(h * M.length) | 0], skin = S[(hash(i, 62) * S.length) | 0]; L2.push({ id: CG.look({ civilian: true, hatted: hat, build: f ? "f" : "m", skin, shirt: f ? c : m[0], pants: f ? (hash(i, 63) < 0.6 ? c : 0xf0ede4) : m[2], hair: HR[(hash(i, 64) * HR.length) | 0], shoes: f ? c : 0x3a2418, sleeve: f && hash(i, 65) < 0.6 ? skin : f ? c : m[0] }), gear: hat ? CG.gearCode({ helmet: f ? HF[(hash(i, 67) * HF.length) | 0] : HM[(hash(i, 67) * HM.length) | 0], brim: 1 }) : 0 }); }
    return L2;
  }

  function* far(C, F) { yield* ground(C, F); yield* rails(C, F); yield* stand(C, F); yield* roofs(C, F); yield* rear(C, F); yield* infield(C, F); yield* paddock(C, F); yield* barns(C, F); yield* yard(C, F); yield* startGate(C, F); yield* machines(C, F); }
  function* near(C, G2) { C.staff.length = 0; C.standing = C.standing.filter(p => !(p[0] > HALL.x0 && p[0] < HALL.x1 && p[2] > HALL.z0 && p[2] < HALL.z1)); C.site.near = C.site.cols.length; yield* hall(C, G2); yield* tickets(C, G2); yield* residents(C, G2); }
  function dropped(C) { C.torn = null; for (const o of C.home || []) o?.H?.dispose(); C.home = null; C.bronze?.dispose(); C.bronze = null; const S = C.site, L2 = new Set(S.cols.splice(S.near)); for (let i = CBZ.colliders.length - 1; i >= 0; i--) if (L2.has(CBZ.colliders[i])) CBZ.colliders.splice(i, 1); CBZ.markCollidersDirty?.(); if (C.gate) { C.gate.cols = (C.gate.cols || []).filter(c => S.cols.includes(c)); setGate(C); } }

  const m = f => Math.round(f * FUR), SPEC = K.HORSE = {
    id: "horse", name: NAME, subtitle: "Horse racing", kind: "racepark", laneW: LANE, dirt: "dirt", mown: 1.5, crowd: 3000, rect: RECT, door: [MID, 80], flood: [0.95, 0.93, 0.86], glow: field, spill: { reach: 24, floor: 0.05, spot: [-30, 96, 26, 0.3] }, lampHex: 0xfff4df, lampSize: 1.7,
    oval: { R, L, xb: XB, W, bank: 0.03, chute: CHUTE },
    distances: [["4.5f", "4 1/2 furlongs", 4.5, 1], ["5f", "5 furlongs", 5, 1], ["6f", "6 furlongs", 6], ["7f", "7 furlongs", 7], ["9f", "1 1/8 miles", 9]].map(([id, name, f, chute]) => { const lap = 2 * (L + PI * R), M = f === 6 ? lap : m(f), n = Math.ceil(M / lap - 1e-6); return { id, name, m: Math.round(M * 10) / 10, gateS: Math.round((n * lap - M) * 10) / 10, chute: !!chute, laps: n }; }),
    plan, far, near, dropped, tick, tote, looks,
    publish(C, api, world) {
      const p = {}; api.gate = {
        stalls: STALLS, place: id => { placeGate(C, id); return distOf(id); }, open: () => { const g = gateOf(C); g.want = 1; g.t = 0; }, close: () => { const g = gateOf(C); g.want = 0; g.open = 0; g.off = 0; swing(C); setGate(C); },
        post: (i, out) => { const d = GD0 + (i + 0.5) * LANE, s = gateOf(C).s - GS; out = world(C.oval.local(s, d, p), out); out.s = s; out.d = d; return out; },
      };
      const at = (x, z, h, out, y) => world({ x, y: y == null ? G : y, z, heading: h }, out);
      api.paddock = { stalls: STALLS, stall: (i, out) => at(SHED.x0 + (i + 0.5) * SHED.w, SHED.z0 + 1.7, -PI / 2, out), ring: (k, out) => { const a = k * 2 * PI; return at(PAD.x + Math.cos(a) * (PAD.rx - 2), PAD.z - Math.sin(a) * (PAD.rz - 2), Math.atan2(-Math.cos(a) * PAD.rz, -Math.sin(a) * PAD.rx), out); }, way: () => [[PAD.x + PAD.rx, PAD.z], [40, 104], [58.5, 96], [58.5, 60], [58.5, 26], [58.5, 14]].map(q => C.site.w(...q)) };
      api.barns = { stalls: SN, stall: (i, out) => { const s = C.stalls[i] || C.stalls[0]; return at(s[0], s[1], s[2], out, G + 0.04); } };
      api.winners = at(WIN.x, WIN.z, 0, {}); api.rail = at(-6, W + 1.6, -PI / 2, {}); api.seat = at(-9.5, LOW.z + 6 * 0.9 + 0.6, -PI / 2, {}, LOW.y + 6 * LOW.rise); api.hall = at(-22, 58.6, PI / 2, {}, HALL.y);
      Object.defineProperty(api, "windows", { get: () => (C.windows || []).map(w => ({ n: w.window, x: w.wx, z: w.wz, ped: w.ped || null })) });
    },
    roads(C, city) {
      if (CBZ.FRONTIER) return;                                       // (frontier/racing.js has it among the roads there)
      const S = C.site, a = [482, S.w(DRIVE, 0)[1]], z = S.w(DRIVE, RECT[3] - 1), pt = p => ({ x: p[0], z: p[1] });
      CBZ.buildHighway?.(city.root, { path: [pt(a), pt(z)], width: 11, lanesPerDir: 1, median: false, laneW: 3.6, theme: "asphalt", guardrail: false, elevated: false, registerRoads: false, owner: "course" });
      if (city.roads) city.roads.push({ x: (a[0] + z[0]) / 2, z: z[1], vertical: false, len: Math.abs(z[0] - a[0]), district: "highway", w: 11, lanesPerDir: 1, laneW: 3.6, venueSite: "racecourse", name: "Racecourse Lane" });
    },
  };
  K.open(SPEC);

  // the hats of a race day: a straw or a felt for the men, a wide brim for the women (Frontier's crowd has its own, frontier/street_hats.js)
  const CG = CBZ.crowdGPU; if (!CBZ.FRONTIER && CG && CG.gear && CBZ.headwear && !CBZ.stickLook) CG.gear((ch, B) => {
    const H = CBZ.headwear, fem = B && B.build === "f"; H.wear(ch, fem ? "sun" : "fedora", { owner: "outfit", color: 0xffffff }); const g = ch._hw && ch._hw.layers && ch._hw.layers.outfit && ch._hw.layers.outfit.group; if (!g) return;
    const at = g.parent, hat = new THREE.Group(); hat.name = "race-hat"; hat.position.copy(g.position); hat.quaternion.copy(g.quaternion); hat.scale.copy(g.scale).multiply({ x: 1.09, y: fem ? 1.2 : 1.1, z: 1.09 }); if (fem) hat.position.y += 0.012; const E = H.geometry(fem ? "sun" : "fedora", ch.headForm || (fem ? "f" : "m"), null, 1);
    for (const k of ["main", "under"]) { const q = E && E.geos[k]; if (!q) continue; const o = new THREE.Mesh(q, new THREE.MeshLambertMaterial({ color: 0xffffff })); o.name = "race-hat"; o.userData.cgGear = 1; o.userData.cgSlot = 8; hat.add(o); } H.wear(ch, null, { owner: "outfit" }); if (at) at.add(hat);
  });
})();
